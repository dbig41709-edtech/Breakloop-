-- BreakLoop Comprehensive Security Hardening Migration
-- 1. Fixes function search_path mutability
-- 2. Replaces broad student_profiles leaderboard read with an anonymized RPC (hides full_name & avatar_path)
-- 3. Locks down student_rewards_state server-managed columns against client tampering
-- 4. Revokes anon privileges across all public tables
-- 5. Configures private "app-files" Storage bucket & strict user-folder RLS policies

-- 1. Safe immutable search_path on shared updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Eliminate cross-user PII exposure on student_profiles & provide anonymized leaderboard RPC
drop policy if exists "student_profiles_select_leaderboard" on public.student_profiles;
drop policy if exists "student_profiles_select_own" on public.student_profiles;
create policy "student_profiles_select_own"
  on public.student_profiles
  for select
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.get_leaderboard_standings()
returns table (
  user_id uuid,
  nickname text,
  avatar_palette integer,
  avatar_pattern integer,
  focus_subject text,
  streak_days integer,
  completed_sessions integer,
  completed_hours_today numeric,
  completed_mcqs_today integer,
  revised_chapter_ids jsonb
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  return query
  select
    sp.user_id,
    sp.nickname,
    sp.avatar_palette,
    sp.avatar_pattern,
    sp.focus_subject,
    sp.streak_days,
    sp.completed_sessions,
    sp.completed_hours_today,
    sp.completed_mcqs_today,
    sp.revised_chapter_ids
  from public.student_profiles sp;
end;
$$;

revoke all on function public.get_leaderboard_standings() from public, anon;
grant execute on function public.get_leaderboard_standings() to authenticated;

-- 3. Protect server-managed rewards & subscription balances from client-side tampering
revoke delete on public.student_rewards_state from anon, authenticated;
drop policy if exists "student_rewards_state_delete_own" on public.student_rewards_state;

create or replace function public.protect_student_rewards_state()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if tg_op = 'INSERT' then
      if new.competition_progress <> '{}'::jsonb
         or new.subscription_state <> '{}'::jsonb
         or new.reward_claims <> '[]'::jsonb then
        raise exception 'Server-managed reward fields cannot be initialized by clients' using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.competition_progress is distinct from old.competition_progress
         or new.subscription_state is distinct from old.subscription_state
         or new.reward_claims is distinct from old.reward_claims then
        raise exception 'Rewards and subscription balances can only be modified by the server' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_student_rewards_state on public.student_rewards_state;
create trigger trg_protect_student_rewards_state
  before insert or update on public.student_rewards_state
  for each row execute function public.protect_student_rewards_state();

-- 4. Revoke all anonymous (anon) table grants across all public schema tables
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
    'study_progress',
    'ai_monthly_budgets',
    'ai_usage_records',
    'community_posts',
    'student_rewards_state',
    'support_submissions',
    'study_sessions',
    'chapter_progress',
    'study_notes',
    'neet_questions',
    'neet_quiz_attempts'
  ]
  loop
    if to_regclass(format('public.%I', tbl)) is not null then
      execute format('revoke all on public.%I from anon', tbl);
    end if;
  end loop;
end $$;

-- 5. Enforce private Storage bucket "app-files" and strict per-user folder RLS
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'app-files',
  'app-files',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain'];

do $$
begin
  alter table storage.objects enable row level security;
exception
  when insufficient_privilege then
    null;
end $$;

drop policy if exists "app_files_select_own" on storage.objects;
create policy "app_files_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "app_files_insert_own" on storage.objects;
create policy "app_files_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "app_files_update_own" on storage.objects;
create policy "app_files_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "app_files_delete_own" on storage.objects;
create policy "app_files_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'app-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
