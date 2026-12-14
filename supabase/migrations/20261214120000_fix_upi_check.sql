-- Postgres regexes cap repetition counts at 255, so {2,256} made every UPI ID save fail.
alter table public.users drop constraint if exists users_upi_id_check;
alter table public.users add constraint users_upi_id_check
  check (upi_id is null or (char_length(upi_id) <= 320 and upi_id ~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z]{2,64}$'));
