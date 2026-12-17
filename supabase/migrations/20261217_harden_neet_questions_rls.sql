-- BreakLoop Question Bank RLS Hardening Migration
-- Restricts students strictly to reading published questions (is_published = true).
-- Blocks students from inserting, updating, deleting, or publishing questions directly via Supabase APIs.
-- Only backend service_role or administrators with app_metadata.role = 'admin' can manage questions.
-- Preserves all existing neet_questions rows, neet_quiz_attempts rows, and student attempt policies.

-- Ensure RLS is active on public.neet_questions
alter table public.neet_questions enable row level security;

-- Remove permissive student write policies from initial migration
drop policy if exists "neet_questions_select_published" on public.neet_questions;
drop policy if exists "neet_questions_insert_auth" on public.neet_questions;
drop policy if exists "neet_questions_update_owner" on public.neet_questions;
drop policy if exists "neet_questions_delete_owner" on public.neet_questions;
drop policy if exists "neet_questions_admin_insert" on public.neet_questions;
drop policy if exists "neet_questions_admin_update" on public.neet_questions;
drop policy if exists "neet_questions_admin_delete" on public.neet_questions;

-- Revoke all anonymous access and student table-level write privileges
revoke all on public.neet_questions from anon;
revoke insert, update, delete on public.neet_questions from authenticated;
grant select on public.neet_questions to authenticated;

-- Students (authenticated) may ONLY read published questions
create policy "neet_questions_select_published"
  on public.neet_questions
  for select
  to authenticated
  using (
    is_published = true
    or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
  );

-- Only administrators (JWT app_metadata.role = 'admin', unforgeable by clients) or service_role can manage questions
create policy "neet_questions_admin_insert"
  on public.neet_questions
  for insert
  to authenticated
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

create policy "neet_questions_admin_update"
  on public.neet_questions
  for update
  to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');

create policy "neet_questions_admin_delete"
  on public.neet_questions
  for delete
  to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin');
