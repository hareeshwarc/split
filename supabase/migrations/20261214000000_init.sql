-- ════════════════════════════════════════════════════════════════════
-- Split — friends-only expense sharing
-- All money is stored as BIGINT minor units (paise). Never floats.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;

-- ── Tables ──────────────────────────────────────────────────────────

create table public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  name        text not null default '',
  avatar_url  text,
  upi_id      text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z]{2,64}$'),
  created_at  timestamptz not null default now()
);

create table public.groups (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 1 and 80),
  invite_code    text not null unique default encode(extensions.gen_random_bytes(9), 'hex'),
  simplify_debts boolean not null default true,
  created_by     uuid not null default auth.uid() references public.users (id),
  created_at     timestamptz not null default now()
);

create table public.group_members (
  group_id  uuid not null references public.groups (id) on delete cascade,
  user_id   uuid not null references public.users (id) on delete cascade,
  role      text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

create table public.expenses (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups (id) on delete cascade,
  paid_by          uuid not null references public.users (id),
  amount_paise     bigint not null check (amount_paise > 0),
  currency         text not null default 'INR' check (char_length(currency) = 3),
  title            text not null check (char_length(title) between 1 and 140),
  category         text not null default 'general',
  expense_date     date not null default current_date,
  receipt_path     text,
  receipt_raw_text text,
  receipt_items    jsonb,
  created_by       uuid not null default auth.uid() references public.users (id),
  created_at       timestamptz not null default now(),
  search_tsv       tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(category, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(receipt_raw_text, '')), 'C')
  ) stored
);
create index expenses_group_date_idx on public.expenses (group_id, expense_date desc, created_at desc);
create index expenses_receipts_idx   on public.expenses (group_id, expense_date desc) where receipt_path is not null;
create index expenses_search_idx     on public.expenses using gin (search_tsv);

create table public.expense_splits (
  id          uuid primary key default gen_random_uuid(),
  expense_id  uuid not null references public.expenses (id) on delete cascade,
  user_id     uuid not null references public.users (id),
  owed_paise  bigint not null check (owed_paise >= 0),
  split_type  text not null check (split_type in ('equal', 'exact', 'percent', 'shares', 'itemized')),
  split_value numeric,
  unique (expense_id, user_id)
);
create index expense_splits_user_idx on public.expense_splits (user_id);

create table public.settlements (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups (id) on delete cascade,
  from_user    uuid not null references public.users (id),
  to_user      uuid not null references public.users (id),
  amount_paise bigint not null check (amount_paise > 0),
  method       text not null default 'upi' check (method in ('upi', 'cash', 'other', 'import')),
  created_by   uuid not null default auth.uid() references public.users (id),
  created_at   timestamptz not null default now(),
  check (from_user <> to_user)
);
create index settlements_group_idx on public.settlements (group_id, created_at desc);

-- Web Push subscriptions (one row per device/browser)
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.users (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ── Helpers (SECURITY DEFINER avoids RLS recursion on group_members) ──

create or replace function public.is_group_member(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid());
$$;

create or replace function public.shares_group_with(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from group_members a join group_members b using (group_id)
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

-- Safe uuid cast for storage paths like "<group_id>/<expense_id>.webp"
create or replace function public.try_uuid(t text)
returns uuid language plpgsql immutable as $$
begin
  return t::uuid;
exception when others then
  return null;
end $$;

-- ── Profile bootstrap from Google OAuth ─────────────────────────────

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Creator automatically becomes admin of a new group
create or replace function public.handle_new_group()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into group_members (group_id, user_id, role) values (new.id, new.created_by, 'admin');
  return new;
end $$;

create trigger on_group_created
  after insert on public.groups
  for each row execute function public.handle_new_group();

-- ── RPCs ────────────────────────────────────────────────────────────

-- Create a group and make the caller its admin in one step
-- (an INSERT … RETURNING would fail RLS because membership is added after the row).
create or replace function public.create_group(p_name text)
returns public.groups language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into groups (name, created_by) values (trim(p_name), auth.uid()) returning * into g;
  return g;
end $$;

-- Join a group by invite code (the only way to become a member besides creating a group)
create or replace function public.join_group(p_invite_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into gid from groups where invite_code = p_invite_code;
  if gid is null then raise exception 'invalid invite code'; end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid())
  on conflict do nothing;
  return gid;
end $$;

-- Public-safe preview for the invite screen (name + member count only)
create or replace function public.invite_preview(p_invite_code text)
returns table (group_id uuid, name text, member_count bigint)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, (select count(*) from group_members m where m.group_id = g.id)
  from groups g where g.invite_code = p_invite_code;
$$;

-- Rotate an invite link (admins only)
create or replace function public.rotate_invite_code(p_group_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if not exists (select 1 from group_members where group_id = p_group_id and user_id = auth.uid() and role = 'admin') then
    raise exception 'only admins can rotate invite links';
  end if;
  update groups set invite_code = encode(extensions.gen_random_bytes(9), 'hex') where id = p_group_id returning invite_code into code;
  return code;
end $$;

-- Create or replace an expense and its splits atomically.
-- p_splits: [{ "user_id": uuid, "owed_paise": int, "split_type": text, "split_value": number|null }]
create or replace function public.save_expense(
  p_id uuid,
  p_group_id uuid,
  p_paid_by uuid,
  p_amount_paise bigint,
  p_title text,
  p_category text,
  p_expense_date date,
  p_splits jsonb,
  p_currency text default 'INR',
  p_receipt_path text default null,
  p_receipt_raw_text text default null,
  p_receipt_items jsonb default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  eid uuid := coalesce(p_id, gen_random_uuid());
  total bigint;
  bad_members int;
begin
  if not is_group_member(p_group_id) then raise exception 'not a member of this group'; end if;
  if not exists (select 1 from group_members where group_id = p_group_id and user_id = p_paid_by) then
    raise exception 'payer is not a member of this group';
  end if;
  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'splits required';
  end if;

  select coalesce(sum((s ->> 'owed_paise')::bigint), 0) into total from jsonb_array_elements(p_splits) s;
  if total <> p_amount_paise then
    raise exception 'splits (%) must add up to amount (%)', total, p_amount_paise;
  end if;

  select count(*) into bad_members
  from jsonb_array_elements(p_splits) s
  where not exists (select 1 from group_members m where m.group_id = p_group_id and m.user_id = (s ->> 'user_id')::uuid);
  if bad_members > 0 then raise exception 'every split must belong to a group member'; end if;

  if p_receipt_path is not null and p_receipt_path not like p_group_id::text || '/%' then
    raise exception 'receipt must live under the group folder';
  end if;

  if exists (select 1 from expenses where id = eid) then
    if not exists (select 1 from expenses where id = eid and group_id = p_group_id) then
      raise exception 'expense belongs to another group';
    end if;
    update expenses set
      paid_by = p_paid_by, amount_paise = p_amount_paise, title = p_title, category = p_category,
      expense_date = p_expense_date, currency = p_currency,
      receipt_path = coalesce(p_receipt_path, receipt_path),
      receipt_raw_text = coalesce(p_receipt_raw_text, receipt_raw_text),
      receipt_items = coalesce(p_receipt_items, receipt_items)
    where id = eid;
    delete from expense_splits where expense_id = eid;
  else
    insert into expenses (id, group_id, paid_by, amount_paise, currency, title, category, expense_date,
                          receipt_path, receipt_raw_text, receipt_items, created_by)
    values (eid, p_group_id, p_paid_by, p_amount_paise, p_currency, p_title, p_category, p_expense_date,
            p_receipt_path, p_receipt_raw_text, p_receipt_items, auth.uid());
  end if;

  insert into expense_splits (expense_id, user_id, owed_paise, split_type, split_value)
  select eid, (s ->> 'user_id')::uuid, (s ->> 'owed_paise')::bigint, s ->> 'split_type', (s ->> 'split_value')::numeric
  from jsonb_array_elements(p_splits) s;

  return eid;
end $$;

-- My net balance in each of my groups (positive = I am owed)
create or replace function public.my_group_balances()
returns table (group_id uuid, net_paise bigint)
language sql stable security definer set search_path = public as $$
  select m.group_id,
    coalesce((select sum(e.amount_paise) from expenses e where e.group_id = m.group_id and e.paid_by = auth.uid()), 0)
  - coalesce((select sum(s.owed_paise) from expense_splits s join expenses e on e.id = s.expense_id
              where e.group_id = m.group_id and s.user_id = auth.uid()), 0)
  + coalesce((select sum(t.amount_paise) from settlements t where t.group_id = m.group_id and t.from_user = auth.uid()), 0)
  - coalesce((select sum(t.amount_paise) from settlements t where t.group_id = m.group_id and t.to_user = auth.uid()), 0)
  from group_members m where m.user_id = auth.uid();
$$;

-- Full-text search across all my groups ("paneer", "indiranagar"), prefix-matched.
create or replace function public.search_expenses(p_query text, p_group_id uuid default null)
returns setof public.expenses
language sql stable security invoker set search_path = public as $$
  with q as (
    select to_tsquery('simple', string_agg(quote_literal(tok) || ':*', ' & ')) as tsq
    from regexp_split_to_table(lower(trim(p_query)), '[^[:alnum:]]+') tok
    where tok <> ''
  )
  select e.* from expenses e, q
  where q.tsq is not null
    and e.search_tsv @@ q.tsq
    and (p_group_id is null or e.group_id = p_group_id)
  order by ts_rank(e.search_tsv, q.tsq) desc, e.expense_date desc
  limit 50;
$$;

-- ── Row-Level Security ─────────────────────────────────────────────

alter table public.users              enable row level security;
alter table public.groups             enable row level security;
alter table public.group_members      enable row level security;
alter table public.expenses           enable row level security;
alter table public.expense_splits     enable row level security;
alter table public.settlements        enable row level security;
alter table public.push_subscriptions enable row level security;

-- users: see yourself and people you share a group with; edit only yourself
create policy users_select on public.users for select to authenticated
  using (id = auth.uid() or shares_group_with(id));
create policy users_update on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- groups
create policy groups_select on public.groups for select to authenticated
  using (is_group_member(id));
create policy groups_update on public.groups for update to authenticated
  using (is_group_member(id)) with check (is_group_member(id));
create policy groups_delete on public.groups for delete to authenticated
  using (exists (select 1 from group_members m where m.group_id = id and m.user_id = auth.uid() and m.role = 'admin'));

-- group_members: visible to co-members; joining only via join_group(); you may leave
create policy members_select on public.group_members for select to authenticated
  using (is_group_member(group_id));
create policy members_delete_self on public.group_members for delete to authenticated
  using (user_id = auth.uid());

-- expenses: members read; writes via save_expense(); members may delete
create policy expenses_select on public.expenses for select to authenticated
  using (is_group_member(group_id));
create policy expenses_delete on public.expenses for delete to authenticated
  using (is_group_member(group_id));

-- expense_splits: readable when the parent expense is
create policy splits_select on public.expense_splits for select to authenticated
  using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));

-- settlements
create policy settlements_select on public.settlements for select to authenticated
  using (is_group_member(group_id));
create policy settlements_insert on public.settlements for insert to authenticated
  with check (
    created_by = auth.uid()
    and is_group_member(group_id)
    and exists (select 1 from group_members m where m.group_id = settlements.group_id and m.user_id = from_user)
    and exists (select 1 from group_members m where m.group_id = settlements.group_id and m.user_id = to_user)
  );
create policy settlements_delete on public.settlements for delete to authenticated
  using (is_group_member(group_id) and (created_by = auth.uid() or from_user = auth.uid() or to_user = auth.uid()));

-- push subscriptions: your own only
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Explicit grants (projects may not auto-expose new tables). RLS still applies to every row.
grant usage on schema public to authenticated;
grant select, update, delete on public.users, public.groups, public.group_members,
  public.expenses, public.expense_splits, public.settlements to authenticated;
grant insert on public.settlements to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant execute on function public.is_group_member, public.shares_group_with, public.try_uuid to authenticated;

-- Lock down direct table writes that must go through RPCs
revoke insert, update on public.expenses, public.expense_splits from authenticated, anon;
revoke insert, update on public.group_members from authenticated, anon;
revoke insert on public.groups from authenticated, anon;
revoke all on function public.create_group, public.save_expense, public.join_group, public.my_group_balances,
  public.rotate_invite_code, public.invite_preview, public.search_expenses from public, anon;
grant execute on function public.create_group, public.save_expense, public.join_group, public.my_group_balances,
  public.rotate_invite_code, public.invite_preview, public.search_expenses to authenticated;

-- ── Realtime ────────────────────────────────────────────────────────
alter table public.expenses       replica identity full;
alter table public.settlements    replica identity full;
alter table public.group_members  replica identity full;
alter publication supabase_realtime add table public.expenses, public.settlements, public.group_members;

-- ── Private receipt storage: receipts/{group_id}/{expense_id}.webp ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and is_group_member(try_uuid((storage.foldername(name))[1])));
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and is_group_member(try_uuid((storage.foldername(name))[1])));
create policy receipts_update on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and is_group_member(try_uuid((storage.foldername(name))[1])));
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and is_group_member(try_uuid((storage.foldername(name))[1])));
