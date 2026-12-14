-- This project doesn't auto-grant API roles on new tables, and the init migration
-- only granted `authenticated`. Edge Functions use `service_role` (which bypasses RLS
-- but still needs table privileges), so `notify` read nothing and sent no pushes.
grant usage on schema public to service_role;
grant select on public.users, public.groups, public.group_members,
  public.expenses, public.expense_splits, public.settlements to service_role;
grant select, delete on public.push_subscriptions to service_role;
