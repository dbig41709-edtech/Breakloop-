-- Append-only Row Level Security for public.ai_usage_records + duplicate fingerprint guard
-- Execute in Supabase SQL Editor: https://supabase.com/dashboard/project/bwhyeeojbvpmlxaaoxqj/sql

grant select, insert on public.ai_usage_records to authenticated;
revoke update, delete on public.ai_usage_records from anon, authenticated;

alter table public.ai_usage_records enable row level security;

drop policy if exists "ai_usage_records_select_own" on public.ai_usage_records;
create policy "ai_usage_records_select_own"
  on public.ai_usage_records
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "ai_usage_records_insert_own" on public.ai_usage_records;
create policy "ai_usage_records_insert_own"
  on public.ai_usage_records
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create unique index if not exists idx_ai_usage_records_dedupe
  on public.ai_usage_records (user_id, month_key, fingerprint)
  where fingerprint is not null;
