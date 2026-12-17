-- BreakLoop Production-Level Real Data Schema & Performance Migration
-- Tables: study_sessions, chapter_progress, leaderboard access & analytics indexes
-- Execute in Supabase SQL Editor: https://supabase.com/dashboard/project/bwhyeeojbvpmlxaaoxqj/sql

-- 1. Real Study Sessions Table
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology', 'Strategy')),
  chapter_id text,
  chapter_title text,
  duration_minutes numeric(6,2) not null check (duration_minutes >= 0),
  started_at timestamptz not null default now(),
  ended_at timestamptz not null default now(),
  session_type text not null default 'focus' check (session_type in ('focus', 'chapter_recall', 'quick_log', 'revision')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Real Chapter Preparation & Syllabus Progress Table
create table if not exists public.chapter_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  chapter_id text not null,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology')),
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  revision_count integer not null default 0 check (revision_count >= 0),
  last_revised_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, chapter_id)
);

-- Indexes for lightning fast queries and aggregation
create index if not exists idx_study_sessions_user_started on public.study_sessions(user_id, started_at desc);
create index if not exists idx_study_sessions_user_subject on public.study_sessions(user_id, subject);
create index if not exists idx_study_sessions_user_created on public.study_sessions(user_id, created_at desc);
create index if not exists idx_chapter_progress_user_subject on public.chapter_progress(user_id, subject);
create index if not exists idx_chapter_progress_user_status on public.chapter_progress(user_id, status);

-- Trigger for updated_at
drop trigger if exists trg_study_sessions_updated_at on public.study_sessions;
create trigger trg_study_sessions_updated_at before update on public.study_sessions for each row execute function public.set_updated_at();

drop trigger if exists trg_chapter_progress_updated_at on public.chapter_progress;
create trigger trg_chapter_progress_updated_at before update on public.chapter_progress for each row execute function public.set_updated_at();

-- Enable Row Level Security
alter table public.study_sessions enable row level security;
alter table public.chapter_progress enable row level security;

-- Strict User Isolation Policies for study_sessions
drop policy if exists "study_sessions_select_own" on public.study_sessions;
create policy "study_sessions_select_own"
  on public.study_sessions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "study_sessions_insert_own" on public.study_sessions;
create policy "study_sessions_insert_own"
  on public.study_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "study_sessions_update_own" on public.study_sessions;
create policy "study_sessions_update_own"
  on public.study_sessions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "study_sessions_delete_own" on public.study_sessions;
create policy "study_sessions_delete_own"
  on public.study_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- Strict User Isolation Policies for chapter_progress
drop policy if exists "chapter_progress_select_own" on public.chapter_progress;
create policy "chapter_progress_select_own"
  on public.chapter_progress for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "chapter_progress_insert_own" on public.chapter_progress;
create policy "chapter_progress_insert_own"
  on public.chapter_progress for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "chapter_progress_update_own" on public.chapter_progress;
create policy "chapter_progress_update_own"
  on public.chapter_progress for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "chapter_progress_delete_own" on public.chapter_progress;
create policy "chapter_progress_delete_own"
  on public.chapter_progress for delete
  to authenticated
  using (auth.uid() = user_id);

-- Authenticated Read Policy for Real Public Leaderboard Standings
-- Allows students to see anonymous competitor ranks without exposing private emails/passwords
drop policy if exists "student_profiles_select_leaderboard" on public.student_profiles;
create policy "student_profiles_select_leaderboard"
  on public.student_profiles for select
  to authenticated
  using (true);
