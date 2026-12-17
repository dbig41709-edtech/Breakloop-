-- BreakLoop Additional Feature Tables: Community Posts, Rewards State & Support Submissions
-- Execute in Supabase SQL Editor: https://supabase.com/dashboard/project/bwhyeeojbvpmlxaaoxqj/sql

-- 12. Community Posts (User-created NEET doubts, discussions, concept notes & replies)
create table if not exists public.community_posts (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (subject in ('Physics', 'Chemistry', 'Biology', 'Strategy')),
  topic text not null,
  kind text not null check (kind in ('Doubt', 'Discussion', 'Concept Note')),
  title text not null,
  body text not null,
  author_handle text not null,
  author_palette integer not null default 0,
  author_pattern integer not null default 0,
  upvotes integer not null default 1 check (upvotes >= 0),
  upvoted_by_me boolean not null default true,
  replies jsonb not null default '[]'::jsonb,
  created_at_ms bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, user_id)
);

-- 13. Student Rewards, Subscription & Competition State
create table if not exists public.student_rewards_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  competition_progress jsonb not null default '{}'::jsonb,
  subscription_state jsonb not null default '{}'::jsonb,
  reward_claims jsonb not null default '[]'::jsonb,
  reported_post_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 14. Help & Support Submissions (Problem Reports & Feedback)
create table if not exists public.support_submissions (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  submission_type text not null check (submission_type in ('problem', 'feedback')),
  subject text not null,
  message text not null,
  created_at_ms bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (id, user_id)
);

create index if not exists idx_community_posts_user_created on public.community_posts(user_id, created_at_ms desc);
create index if not exists idx_support_submissions_user_created on public.support_submissions(user_id, created_at_ms desc);

-- Reuse public.set_updated_at() created in 20261214_breakloop_schema.sql
drop trigger if exists trg_community_posts_updated_at on public.community_posts;
create trigger trg_community_posts_updated_at before update on public.community_posts for each row execute function public.set_updated_at();

drop trigger if exists trg_student_rewards_state_updated_at on public.student_rewards_state;
create trigger trg_student_rewards_state_updated_at before update on public.student_rewards_state for each row execute function public.set_updated_at();

drop trigger if exists trg_support_submissions_updated_at on public.support_submissions;
create trigger trg_support_submissions_updated_at before update on public.support_submissions for each row execute function public.set_updated_at();

-- Strict Row Level Security (authenticated users only own rows)
alter table public.community_posts enable row level security;
alter table public.student_rewards_state enable row level security;
alter table public.support_submissions enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'community_posts',
    'student_rewards_state',
    'support_submissions'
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
