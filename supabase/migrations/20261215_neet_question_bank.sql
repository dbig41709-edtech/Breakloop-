-- BreakLoop NEET Question Bank & Quiz Attempts Migration
-- Execute in Supabase SQL Editor: https://supabase.com/dashboard/project/bwhyeeojbvpmlxaaoxqj/sql

create table if not exists public.neet_questions (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology', 'Strategy')),
  chapter text not null,
  difficulty text not null default 'Medium' check (difficulty in ('Easy', 'Medium', 'Hard')),
  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  correct_option integer not null check (correct_option between 1 and 4),
  correct_answer text not null,
  explanation text not null default '',
  image_path text,
  is_published boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.neet_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  subject text,
  chapter text,
  total_questions integer not null check (total_questions > 0),
  correct_count integer not null check (correct_count >= 0),
  incorrect_count integer not null check (incorrect_count >= 0),
  score_percentage numeric(5,2) not null check (score_percentage between 0 and 100),
  answers_snapshot jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for efficient pagination and queries (supports 10,000+ questions)
create index if not exists idx_neet_questions_subject_chapter on public.neet_questions(subject, chapter);
create index if not exists idx_neet_questions_published on public.neet_questions(is_published);
create index if not exists idx_neet_questions_code on public.neet_questions(code) where code is not null;
create index if not exists idx_neet_attempts_user_created on public.neet_quiz_attempts(user_id, created_at desc);

-- updated_at triggers
drop trigger if exists trg_neet_questions_updated_at on public.neet_questions;
create trigger trg_neet_questions_updated_at before update on public.neet_questions for each row execute function public.set_updated_at();

drop trigger if exists trg_neet_quiz_attempts_updated_at on public.neet_quiz_attempts;
create trigger trg_neet_quiz_attempts_updated_at before update on public.neet_quiz_attempts for each row execute function public.set_updated_at();

-- Row Level Security
alter table public.neet_questions enable row level security;
alter table public.neet_quiz_attempts enable row level security;

-- neet_questions policies: authenticated users can read published questions; admins/authenticated users can manage questions
drop policy if exists "neet_questions_select_published" on public.neet_questions;
create policy "neet_questions_select_published"
  on public.neet_questions
  for select
  to authenticated
  using (is_published = true or auth.uid() = created_by);

drop policy if exists "neet_questions_insert_auth" on public.neet_questions;
create policy "neet_questions_insert_auth"
  on public.neet_questions
  for insert
  to authenticated
  with check (auth.uid() = created_by or created_by is null);

drop policy if exists "neet_questions_update_owner" on public.neet_questions;
create policy "neet_questions_update_owner"
  on public.neet_questions
  for update
  to authenticated
  using (auth.uid() = created_by or created_by is null)
  with check (auth.uid() = created_by or created_by is null);

drop policy if exists "neet_questions_delete_owner" on public.neet_questions;
create policy "neet_questions_delete_owner"
  on public.neet_questions
  for delete
  to authenticated
  using (auth.uid() = created_by or created_by is null);

-- neet_quiz_attempts policies: strict user isolation
drop policy if exists "neet_quiz_attempts_select_own" on public.neet_quiz_attempts;
create policy "neet_quiz_attempts_select_own"
  on public.neet_quiz_attempts
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "neet_quiz_attempts_insert_own" on public.neet_quiz_attempts;
create policy "neet_quiz_attempts_insert_own"
  on public.neet_quiz_attempts
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "neet_quiz_attempts_update_own" on public.neet_quiz_attempts;
create policy "neet_quiz_attempts_update_own"
  on public.neet_quiz_attempts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "neet_quiz_attempts_delete_own" on public.neet_quiz_attempts;
create policy "neet_quiz_attempts_delete_own"
  on public.neet_quiz_attempts
  for delete
  to authenticated
  using (auth.uid() = user_id);
