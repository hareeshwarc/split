-- Automatic settle-up reminders: Split nudges people who owe, so friends don't have to.

-- 0 = off, otherwise remind each debtor at most once every N days.
alter table public.groups add column if not exists reminder_days int not null default 3
  check (reminder_days in (0, 1, 3, 7));
-- Last time anyone pressed "Remind everyone now" (rate limit).
alter table public.groups add column if not exists last_nudge_at timestamptz;

create table if not exists public.reminder_log (
  group_id     uuid not null references public.groups (id) on delete cascade,
  user_id      uuid not null references public.users (id) on delete cascade,
  last_sent_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.reminder_log enable row level security;
-- No client policies: only the reminder function (service role) touches it.
grant select, insert, update, delete on public.reminder_log to service_role;
grant update on public.groups to service_role;

-- Old categories → the trimmed list (transport/travel → fuel, rent → stay, the rest → general).
update public.expenses set category = case category
    when 'transport' then 'fuel' when 'travel' then 'fuel' when 'rent' then 'stay'
    when 'utilities' then 'general' when 'entertainment' then 'general' else category end
  where category in ('transport', 'travel', 'rent', 'utilities', 'entertainment');

-- Daily at 19:00 IST (13:30 UTC): call the remind function with a shared secret kept in Vault.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'split-daily-reminders';
select cron.schedule(
  'split-daily-reminders',
  '30 13 * * *',
  $job$
  select net.http_post(
    url := 'https://lsyarjbzptvcbnuhqoeu.supabase.co/functions/v1/remind',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'remind_cron_secret')
    ),
    body := '{"source":"cron"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);

-- Members may edit only these group fields (not invite_code, created_by or the nudge cooldown).
revoke update on public.groups from authenticated;
grant update (name, simplify_debts, reminder_days) on public.groups to authenticated;
