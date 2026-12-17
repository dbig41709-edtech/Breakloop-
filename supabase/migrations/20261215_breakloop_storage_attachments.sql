-- BreakLoop Supabase Storage Paths & Study Notes Migration
-- Bucket: private "app-files" (user-folder isolated: ${auth.uid()}/${featureName}/${itemId}/${uuid}.${extension})
-- Prerequisite: run 20261214_breakloop_schema.sql and 20261215_breakloop_community_rewards_support.sql first if those tables do not exist yet.
-- Execute in Supabase SQL Editor: https://supabase.com/dashboard/project/bwhyeeojbvpmlxaaoxqj/sql

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Student Profile Avatar path
alter table if exists public.student_profiles
  add column if not exists avatar_path text;

-- 2. NEET Community Post attachments (reply attachments live in replies jsonb elements)
alter table if exists public.community_posts
  add column if not exists attachments jsonb not null default '[]'::jsonb;

-- 3. Help & Support ticket attachments
alter table if exists public.support_submissions
  add column if not exists attachments jsonb not null default '[]'::jsonb;

-- 4. AI Study Planner Weekly Task attachments
alter table if exists public.weekly_tasks
  add column if not exists attachments jsonb not null default '[]'::jsonb;

-- 5. AI Study Planner Backlog Item attachments
alter table if exists public.backlog_items
  add column if not exists attachments jsonb not null default '[]'::jsonb;

-- 6. Study Workspace Session Notes + attachments
create table if not exists public.study_notes (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology', 'Strategy')),
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  created_at_ms bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, user_id)
);

grant select, insert, update, delete on public.study_notes to authenticated;

create index if not exists idx_study_notes_user_created
  on public.study_notes(user_id, created_at_ms desc);

drop trigger if exists trg_study_notes_updated_at on public.study_notes;
create trigger trg_study_notes_updated_at
  before update on public.study_notes
  for each row execute function public.set_updated_at();

alter table public.study_notes enable row level security;

drop policy if exists "study_notes_select_own" on public.study_notes;
create policy "study_notes_select_own"
  on public.study_notes
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "study_notes_insert_own" on public.study_notes;
create policy "study_notes_insert_own"
  on public.study_notes
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "study_notes_update_own" on public.study_notes;
create policy "study_notes_update_own"
  on public.study_notes
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "study_notes_delete_own" on public.study_notes;
create policy "study_notes_delete_own"
  on public.study_notes
  for delete
  to authenticated
  using (auth.uid() = user_id);
