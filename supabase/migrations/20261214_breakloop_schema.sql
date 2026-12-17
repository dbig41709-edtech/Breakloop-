-- BreakLoop NEET Preparation & AI Study Planner Schema
-- Execute in Supabase SQL Editor: https://supabase.com/dashboard/project/bwhyeeojbvpmlxaaoxqj/sql

create extension if not exists pgcrypto;

-- Shared updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Student Profiles
create table if not exists public.student_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Aarav Sharma',
  nickname text not null default 'FocusedLearner',
  avatar_palette integer not null default 1 check (avatar_palette between 0 and 10),
  avatar_pattern integer not null default 0 check (avatar_pattern between 0 and 10),
  target_year text not null default 'NEET 2027',
  focus_subject text not null default 'Physics' check (focus_subject in ('Physics', 'Chemistry', 'Biology', 'Strategy')),
  daily_hours_goal numeric(4,2) not null default 6 check (daily_hours_goal >= 1 and daily_hours_goal <= 16),
  daily_mcq_goal integer not null default 90 check (daily_mcq_goal >= 10 and daily_mcq_goal <= 500),
  completed_hours_today numeric(5,2) not null default 0 check (completed_hours_today >= 0),
  completed_mcqs_today integer not null default 0 check (completed_mcqs_today >= 0),
  completed_sessions integer not null default 0 check (completed_sessions >= 0),
  streak_days integer not null default 0 check (streak_days >= 0),
  revised_chapter_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Student Preferences
create table if not exists public.student_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme_accent text not null default 'blue-violet' check (theme_accent in ('blue-violet', 'cobalt', 'indigo')),
  language text not null default 'English' check (language in ('English', 'English (India)', 'Hinglish')),
  dark_mode boolean not null default false,
  notifications jsonb not null default '{"studyReminders":true,"communityReplies":true,"mockReviewNudges":true,"quietFocusHours":false}'::jsonb,
  privacy jsonb not null default '{"keepCommunityAnonymous":true,"hideActivityStatus":false,"allowDiagnostics":false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. AI Study Planner Settings & Setup Profile
create table if not exists public.planner_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  onboarding_completed boolean not null default false,
  target_exam text not null default 'NEET',
  target_exam_date text not null default '2027-05-03',
  daily_hours numeric(4,2) not null default 6 check (daily_hours >= 1 and daily_hours <= 16),
  coaching_timing text not null default '',
  wake_time text not null default '06:00',
  sleep_time text not null default '23:00',
  syllabus_completion_pct integer not null default 35 check (syllabus_completion_pct between 0 and 100),
  completed_chapter_ids jsonb not null default '[]'::jsonb,
  weak_subjects jsonb not null default '[]'::jsonb,
  difficult_chapter_ids jsonb not null default '[]'::jsonb,
  lecture_backlog_count integer not null default 0 check (lecture_backlog_count >= 0),
  preferred_session_minutes integer not null default 50 check (preferred_session_minutes between 15 and 240),
  daily_revision_goal_minutes integer not null default 45 check (daily_revision_goal_minutes between 0 and 360),
  daily_mcq_goal integer not null default 90 check (daily_mcq_goal >= 10 and daily_mcq_goal <= 500),
  weekly_mock_preference text not null default 'Sunday Full/Part Mock',
  study_preference text not null default 'Balanced' check (study_preference in ('Balanced', 'Intensive', 'Flexible')),
  weekly_targets jsonb not null default '{"hours":36,"mcqs":540,"chapters":4,"revisions":5}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Monthly Plans
create table if not exists public.monthly_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  target_chapter_count integer not null default 6 check (target_chapter_count >= 1),
  target_mcqs integer not null default 1800 check (target_mcqs >= 0),
  target_revisions integer not null default 12 check (target_revisions >= 0),
  target_mocks integer not null default 4 check (target_mocks >= 0),
  weekly_focus_summary jsonb not null default '[]'::jsonb,
  chapter_assignments jsonb not null default '[]'::jsonb,
  mocks jsonb not null default '[]'::jsonb,
  generated_by text not null default 'local' check (generated_by in ('gemini', 'local')),
  generated_at bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month_key)
);

-- 5. Weekly Tasks (Daily tasks generated inside weekly/monthly planner)
create table if not exists public.weekly_tasks (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology', 'Strategy')),
  category text not null check (category in ('chapter', 'lecture', 'ncert', 'dpp', 'pyq', 'revision', 'mock', 'break')),
  task_date text not null,
  duration_minutes integer not null check (duration_minutes >= 5 and duration_minutes <= 480),
  completed boolean not null default false,
  priority text not null check (priority in ('high', 'medium', 'low')),
  chapter_id text,
  notes text,
  source text not null default 'local' check (source in ('ai', 'local', 'custom')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, user_id)
);

-- 6. Study Goals
create table if not exists public.study_goals (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('monthly-chapters', 'weekly-hours', 'questions', 'revisions', 'mocks', 'backlog')),
  title text not null,
  target integer not null check (target >= 0),
  unit text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, user_id)
);

-- 7. Backlog Items
create table if not exists public.backlog_items (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology')),
  kind text not null check (kind in ('lectures', 'notes', 'dpp', 'questions', 'revisions', 'ncert')),
  priority text not null check (priority in ('high', 'medium', 'low')),
  estimated_minutes integer not null check (estimated_minutes >= 5 and estimated_minutes <= 600),
  due_date text not null,
  chapter_id text,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, user_id)
);

-- 8. Spaced Revision Entries
create table if not exists public.revision_entries (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  chapter_id text not null,
  title text not null,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology')),
  stage smallint not null check (stage in (1, 2, 3)),
  next_revision_date text not null,
  last_revised_date text,
  is_weak_chapter boolean not null default false,
  completed_count integer not null default 0 check (completed_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, user_id)
);

-- 9. Study Progress & Recommendations Metadata
create table if not exists public.study_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  flashcard_progress jsonb not null default '{}'::jsonb,
  ai_recommendations jsonb not null default '[]'::jsonb,
  ai_plan_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. AI Monthly Budgets (Server-managed only; students can READ own row, NEVER modify)
create table if not exists public.ai_monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  monthly_budget_inr numeric(10,4) not null default 5.0000 check (monthly_budget_inr >= 0 and monthly_budget_inr <= 5.0000),
  total_cost_inr numeric(10,6) not null default 0 check (total_cost_inr >= 0),
  total_api_calls integer not null default 0 check (total_api_calls >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month_key)
);

-- 11. AI Usage Records (Server-managed audit ledger; students can READ own rows, NEVER modify)
create table if not exists public.ai_usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  action_type text not null check (action_type in ('monthly_plan', 'weekly_plan', 'backlog_revision_strategy', 'progress_insights', 'smart_replan')),
  model text not null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  estimated_cost_inr numeric(10,6) not null default 0 check (estimated_cost_inr >= 0),
  fingerprint text,
  cached boolean not null default false,
  created_at timestamptz not null default now()
);

-- Indexes for query performance
create index if not exists idx_monthly_plans_user_month on public.monthly_plans(user_id, month_key);
create index if not exists idx_weekly_tasks_user_date on public.weekly_tasks(user_id, task_date);
create index if not exists idx_backlog_items_user_due on public.backlog_items(user_id, due_date);
create index if not exists idx_revision_entries_user_next on public.revision_entries(user_id, next_revision_date);
create index if not exists idx_ai_usage_user_month on public.ai_usage_records(user_id, month_key);

-- updated_at triggers
drop trigger if exists trg_student_profiles_updated_at on public.student_profiles;
create trigger trg_student_profiles_updated_at before update on public.student_profiles for each row execute function public.set_updated_at();

drop trigger if exists trg_student_preferences_updated_at on public.student_preferences;
create trigger trg_student_preferences_updated_at before update on public.student_preferences for each row execute function public.set_updated_at();

drop trigger if exists trg_planner_settings_updated_at on public.planner_settings;
create trigger trg_planner_settings_updated_at before update on public.planner_settings for each row execute function public.set_updated_at();

drop trigger if exists trg_monthly_plans_updated_at on public.monthly_plans;
create trigger trg_monthly_plans_updated_at before update on public.monthly_plans for each row execute function public.set_updated_at();

drop trigger if exists trg_weekly_tasks_updated_at on public.weekly_tasks;
create trigger trg_weekly_tasks_updated_at before update on public.weekly_tasks for each row execute function public.set_updated_at();

drop trigger if exists trg_study_goals_updated_at on public.study_goals;
create trigger trg_study_goals_updated_at before update on public.study_goals for each row execute function public.set_updated_at();

drop trigger if exists trg_backlog_items_updated_at on public.backlog_items;
create trigger trg_backlog_items_updated_at before update on public.backlog_items for each row execute function public.set_updated_at();

drop trigger if exists trg_revision_entries_updated_at on public.revision_entries;
create trigger trg_revision_entries_updated_at before update on public.revision_entries for each row execute function public.set_updated_at();

drop trigger if exists trg_study_progress_updated_at on public.study_progress;
create trigger trg_study_progress_updated_at before update on public.study_progress for each row execute function public.set_updated_at();

drop trigger if exists trg_ai_monthly_budgets_updated_at on public.ai_monthly_budgets;
create trigger trg_ai_monthly_budgets_updated_at before update on public.ai_monthly_budgets for each row execute function public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (STRICT USER ISOLATION)
-- ============================================================================

alter table public.student_profiles enable row level security;
alter table public.student_preferences enable row level security;
alter table public.planner_settings enable row level security;
alter table public.monthly_plans enable row level security;
alter table public.weekly_tasks enable row level security;
alter table public.study_goals enable row level security;
alter table public.backlog_items enable row level security;
alter table public.revision_entries enable row level security;
alter table public.study_progress enable row level security;
alter table public.ai_monthly_budgets enable row level security;
alter table public.ai_usage_records enable row level security;

-- Helper policy cleanup + creation for student-owned tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'student_profiles',
    'student_preferences',
    'planner_settings',
    'monthly_plans',
    'weekly_tasks',
    'study_goals',
    'backlog_items',
    'revision_entries',
    'study_progress'
  ]
  loop
    execute format('drop policy if exists "%s_select_own" on public.%I', tbl, tbl);
    execute format('drop policy if exists "%s_insert_own" on public.%I', tbl, tbl);
    execute format('drop policy if exists "%s_update_own" on public.%I', tbl, tbl);
    execute format('drop policy if exists "%s_delete_own" on public.%I', tbl, tbl);

    execute format(
      'create policy "%s_select_own" on public.%I for select to authenticated using (auth.uid() = user_id)',
      tbl, tbl
    );
    execute format(
      'create policy "%s_insert_own" on public.%I for insert to authenticated with check (auth.uid() = user_id)',
      tbl, tbl
    );
    execute format(
      'create policy "%s_update_own" on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      tbl, tbl
    );
    execute format(
      'create policy "%s_delete_own" on public.%I for delete to authenticated using (auth.uid() = user_id)',
      tbl, tbl
    );
  end loop;
end $$;

-- Strictly READ-ONLY policies for AI budget and usage ledger tables
-- Students CANNOT insert, update, delete, reset usage, or increase their monthly budget cap.
drop policy if exists "ai_monthly_budgets_select_own" on public.ai_monthly_budgets;
create policy "ai_monthly_budgets_select_own"
  on public.ai_monthly_budgets
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "ai_usage_records_select_own" on public.ai_usage_records;
create policy "ai_usage_records_select_own"
  on public.ai_usage_records
  for select
  to authenticated
  using (auth.uid() = user_id);

revoke insert, update, delete on public.ai_monthly_budgets from anon, authenticated;
revoke insert, update, delete on public.ai_usage_records from anon, authenticated;
