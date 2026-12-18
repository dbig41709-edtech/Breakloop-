import {
  formatSupabaseError,
  isMissingSchemaError,
} from '../lib/supabaseClient';
import { supabase } from '../supabaseClient.js';
import type {
  AppSettingsState,
  StudentProfile,
  StudyNoteItem,
  SupportSubmission,
} from '../types/appState';
import type { CommunityPost, CommunityReply } from '../types/community';
import type { FlashcardProgressMap } from '../types/flashcards';
import type {
  CompetitionProgressState,
  RewardClaimRecord,
  StudentSubscriptionState,
} from '../types/leaderboard';
import type {
  AiPlannerActionType,
  AiRecommendationCard,
  AiUsageLedgerSummary,
  AiUsageRecordRow,
  BacklogItem,
  MonthlyTargetPlan,
  PlannerSetupProfile,
  RevisionEntry,
  StudyGoalItem,
  StudyPlannerState,
  PlannerTask,
} from '../types/planner';
import type { StoredAttachment } from '../types/storage';
import { deletePrivateFiles } from './supabaseStorage';

function normalizeAttachments(raw: unknown): StoredAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((item) => typeof item.path === 'string' && item.path.trim().length > 0)
    .map((item) => ({
      id: typeof item.id === 'string' && item.id ? item.id : String(item.path),
      path: String(item.path),
      name: typeof item.name === 'string' && item.name ? item.name : 'Attachment',
      mimeType:
        typeof item.mimeType === 'string' && item.mimeType
          ? item.mimeType
          : 'application/octet-stream',
      size: Number(item.size ?? 0),
      createdAt: Number(item.createdAt ?? Date.now()),
    }));
}

function collectCommunityAttachmentPaths(
  post?: Pick<CommunityPost, 'attachments' | 'replies'> | null
): string[] {
  if (!post) return [];
  const paths: string[] = [];
  for (const att of post.attachments ?? []) {
    if (att?.path) paths.push(att.path);
  }
  for (const reply of post.replies ?? []) {
    for (const att of reply?.attachments ?? []) {
      if (att?.path) paths.push(att.path);
    }
  }
  return paths;
}

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'schema-pending' | 'error';

export interface CrudResult<T = void> {
  ok: boolean;
  data?: T;
  schemaPending?: boolean;
  error?: string;
}

export interface CloudSyncResult {
  status: CloudSyncStatus;
  message: string;
}

export interface StudentCloudSnapshot {
  hasRemoteProfile: boolean;
  hasRemotePlanner: boolean;
  profile?: Partial<StudentProfile>;
  settings?: Partial<AppSettingsState>;
  isDark?: boolean;
  flashcardProgress?: FlashcardProgressMap;
  planner?: Partial<StudyPlannerState>;
  aiUsage?: AiUsageLedgerSummary | null;
}

export async function fetchStudentCloudSnapshot(
  userId: string,
  monthKey: string
): Promise<{
  status: CloudSyncStatus;
  message: string;
  snapshot?: StudentCloudSnapshot;
}> {
  try {
    const [
      profileRes,
      prefsRes,
      plannerSettingsRes,
      monthlyPlanRes,
      tasksRes,
      goalsRes,
      backlogRes,
      revisionsRes,
      progressRes,
      budgetRes,
      usageRes,
    ] = await Promise.all([
      supabase.from('student_profiles').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('student_preferences').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('planner_settings').select('*').eq('user_id', userId).maybeSingle(),
      supabase
        .from('monthly_plans')
        .select('*')
        .eq('user_id', userId)
        .eq('month_key', monthKey)
        .maybeSingle(),
      supabase.from('weekly_tasks').select('*').eq('user_id', userId),
      supabase.from('study_goals').select('*').eq('user_id', userId),
      supabase.from('backlog_items').select('*').eq('user_id', userId),
      supabase.from('revision_entries').select('*').eq('user_id', userId),
      supabase.from('study_progress').select('*').eq('user_id', userId).maybeSingle(),
      supabase
        .from('ai_monthly_budgets')
        .select('*')
        .eq('user_id', userId)
        .eq('month_key', monthKey)
        .maybeSingle(),
      supabase
        .from('ai_usage_records')
        .select(
          'id, user_id, month_key, action_type, model, input_tokens, output_tokens, estimated_cost_inr, fingerprint, cached, created_at'
        )
        .eq('user_id', userId)
        .eq('month_key', monthKey)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    const errors = [
      profileRes.error,
      prefsRes.error,
      plannerSettingsRes.error,
      monthlyPlanRes.error,
      tasksRes.error,
      goalsRes.error,
      backlogRes.error,
      revisionsRes.error,
      progressRes.error,
      budgetRes.error,
      usageRes.error,
    ].filter(Boolean);

    if (errors.some((e) => isMissingSchemaError(e))) {
      return {
        status: 'schema-pending',
        message:
          'Signed in to Supabase Auth. Run the SQL migration in Supabase SQL Editor to activate cloud table sync.',
      };
    }

    if (errors.length > 0) {
      return {
        status: 'error',
        message: formatSupabaseError(errors[0], 'Failed to read cloud study data.'),
      };
    }

    const pRow = profileRes.data;
    const prefRow = prefsRes.data;
    const psRow = plannerSettingsRes.data;
    const mpRow = monthlyPlanRes.data;
    const progRow = progressRes.data;

    const countsByAction: Record<AiPlannerActionType, number> = {
      monthly_plan: 0,
      weekly_plan: 0,
      backlog_revision_strategy: 0,
      progress_insights: 0,
      smart_replan: 0,
    };
    let inputTokens = 0;
    let outputTokens = 0;
    let totalCostInr = 0;
    let apiCalls = 0;

    const records: AiUsageRecordRow[] = (usageRes.data ?? []).map((row) => {
      const action = row.action_type as AiPlannerActionType;
      if (action in countsByAction) {
        countsByAction[action] += 1;
      }
      inputTokens += Number(row.input_tokens ?? 0);
      outputTokens += Number(row.output_tokens ?? 0);
      totalCostInr += Number(row.estimated_cost_inr ?? 0);
      apiCalls += 1;
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        month_key: String(row.month_key),
        action_type: action,
        model: String(row.model),
        input_tokens: Number(row.input_tokens ?? 0),
        output_tokens: Number(row.output_tokens ?? 0),
        estimated_cost_inr: Number(row.estimated_cost_inr ?? 0),
        fingerprint: row.fingerprint ? String(row.fingerprint) : null,
        cached: Boolean(row.cached),
        created_at: String(row.created_at),
      };
    });

    const monthlyBudgetInr = Math.min(
      5.0,
      Math.max(0, Number(budgetRes.data?.monthly_budget_inr ?? 5.0))
    );
    const estimatedCostInr = Number(
      Math.max(Number(budgetRes.data?.total_cost_inr ?? 0), totalCostInr).toFixed(6)
    );

    const aiUsage: AiUsageLedgerSummary = {
      monthKey,
      geminiConfigured: true,
      model: records[0]?.model || 'gemini-3.5-flash-lite',
      monthlyBudgetInr,
      inputTokens,
      outputTokens,
      apiCalls,
      estimatedCostInr,
      remainingBudgetInr: Number(
        Math.max(0, monthlyBudgetInr - estimatedCostInr).toFixed(6)
      ),
      countsByAction,
      limitsByAction: {
        monthly_plan: 1,
        weekly_plan: 4,
        backlog_revision_strategy: 3,
        progress_insights: 3,
        smart_replan: 3,
      },
      records,
    };

    const snapshot: StudentCloudSnapshot = {
      hasRemoteProfile: Boolean(pRow),
      hasRemotePlanner: Boolean(psRow || mpRow || (tasksRes.data && tasksRes.data.length > 0)),
      aiUsage,
    };

    if (pRow) {
      snapshot.profile = {
        name: pRow.full_name,
        nickname: pRow.nickname,
        avatarPalette: pRow.avatar_palette,
        avatarPattern: pRow.avatar_pattern,
        avatarPath:
          typeof pRow.avatar_path === 'string' && pRow.avatar_path.trim()
            ? pRow.avatar_path.trim()
            : undefined,
        targetYear: pRow.target_year,
        focusSubject: pRow.focus_subject,
        dailyHoursGoal: Number(pRow.daily_hours_goal),
        dailyMcqGoal: Number(pRow.daily_mcq_goal),
        completedHoursToday: Number(pRow.completed_hours_today),
        completedMcqsToday: Number(pRow.completed_mcqs_today),
        completedSessions: Number(pRow.completed_sessions),
        streakDays: Number(pRow.streak_days),
        revisedChapterIds: Array.isArray(pRow.revised_chapter_ids)
          ? pRow.revised_chapter_ids
          : [],
      };
    }

    if (prefRow) {
      snapshot.isDark = Boolean(prefRow.dark_mode);
      snapshot.settings = {
        themeAccent: prefRow.theme_accent,
        language: prefRow.language,
        notifications: prefRow.notifications,
        privacy: prefRow.privacy,
      };
    }

    if (progRow && progRow.flashcard_progress) {
      snapshot.flashcardProgress = progRow.flashcard_progress as FlashcardProgressMap;
    }

    if (snapshot.hasRemotePlanner) {
      const plannerPatch: Partial<StudyPlannerState> = {
        studentId: userId,
      };

      if (psRow) {
        plannerPatch.setup = {
          onboardingCompleted: Boolean(psRow.onboarding_completed),
          targetExam: 'NEET',
          targetExamDate: psRow.target_exam_date,
          dailyHours: Number(psRow.daily_hours),
          coachingTiming: psRow.coaching_timing,
          wakeTime: psRow.wake_time,
          sleepTime: psRow.sleep_time,
          syllabusCompletionPct: Number(psRow.syllabus_completion_pct),
          completedChapterIds: Array.isArray(psRow.completed_chapter_ids)
            ? psRow.completed_chapter_ids
            : [],
          weakSubjects: Array.isArray(psRow.weak_subjects) ? psRow.weak_subjects : [],
          difficultChapterIds: Array.isArray(psRow.difficult_chapter_ids)
            ? psRow.difficult_chapter_ids
            : [],
          lectureBacklogCount: Number(psRow.lecture_backlog_count),
          preferredSessionMinutes: Number(psRow.preferred_session_minutes),
          dailyRevisionGoalMinutes: Number(psRow.daily_revision_goal_minutes),
          dailyMcqGoal: Number(psRow.daily_mcq_goal),
          weeklyMockPreference: psRow.weekly_mock_preference,
          studyPreference: psRow.study_preference,
        } as PlannerSetupProfile;

        if (psRow.weekly_targets) {
          plannerPatch.weeklyTargets = psRow.weekly_targets;
        }
      }

      if (mpRow) {
        plannerPatch.monthlyPlan = {
          monthKey: mpRow.month_key,
          targetChapterCount: Number(mpRow.target_chapter_count),
          targetMcqs: Number(mpRow.target_mcqs),
          targetRevisions: Number(mpRow.target_revisions),
          targetMocks: Number(mpRow.target_mocks),
          weeklyFocusSummary: Array.isArray(mpRow.weekly_focus_summary)
            ? mpRow.weekly_focus_summary
            : [],
          chapterAssignments: Array.isArray(mpRow.chapter_assignments)
            ? mpRow.chapter_assignments
            : [],
          mocks: Array.isArray(mpRow.mocks) ? mpRow.mocks : [],
          generatedBy: mpRow.generated_by === 'gemini' ? 'gemini' : 'local',
          generatedAt: Number(mpRow.generated_at ?? Date.now()),
        } as MonthlyTargetPlan;
      }

      if (tasksRes.data && tasksRes.data.length > 0) {
        plannerPatch.tasks = tasksRes.data.map(
          (row): PlannerTask => ({
            id: row.id,
            title: row.title,
            subject: row.subject,
            category: row.category,
            date: row.task_date,
            durationMinutes: Number(row.duration_minutes),
            completed: Boolean(row.completed),
            priority: row.priority,
            chapterId: row.chapter_id ?? undefined,
            notes: row.notes ?? undefined,
            attachments: normalizeAttachments(row.attachments),
            source: row.source,
          })
        );
      }

      if (goalsRes.data && goalsRes.data.length > 0) {
        plannerPatch.goals = goalsRes.data.map(
          (row): StudyGoalItem => ({
            id: row.id,
            kind: row.kind,
            title: row.title,
            target: Number(row.target),
            unit: row.unit,
          })
        );
      }

      if (backlogRes.data) {
        plannerPatch.backlog = backlogRes.data.map(
          (row): BacklogItem => ({
            id: row.id,
            title: row.title,
            subject: row.subject,
            kind: row.kind,
            priority: row.priority,
            estimatedMinutes: Number(row.estimated_minutes),
            dueDate: row.due_date,
            chapterId: row.chapter_id ?? undefined,
            completed: Boolean(row.completed),
            attachments: normalizeAttachments(row.attachments),
          })
        );
      }

      if (revisionsRes.data) {
        plannerPatch.revisions = revisionsRes.data.map(
          (row): RevisionEntry => ({
            id: row.id,
            chapterId: row.chapter_id,
            title: row.title,
            subject: row.subject,
            stage: Number(row.stage) as 1 | 2 | 3,
            nextRevisionDate: row.next_revision_date,
            lastRevisedDate: row.last_revised_date ?? undefined,
            isWeakChapter: Boolean(row.is_weak_chapter),
            completedCount: Number(row.completed_count),
          })
        );
      }

      if (progRow) {
        if (Array.isArray(progRow.ai_recommendations)) {
          plannerPatch.recommendations =
            progRow.ai_recommendations as AiRecommendationCard[];
        }
        if (progRow.ai_plan_meta) {
          plannerPatch.aiPlanMeta = progRow.ai_plan_meta;
        }
      }

      snapshot.planner = plannerPatch;
    }

    return {
      status: 'synced',
      message: 'Cloud data synced with Supabase.',
      snapshot,
    };
  } catch (err) {
    return {
      status: 'error',
      message: formatSupabaseError(err, 'Unable to fetch cloud study snapshot.'),
    };
  }
}

export async function syncProfileAndPreferencesToCloud(
  userId: string,
  profile: StudentProfile,
  settings: AppSettingsState,
  isDark: boolean,
  flashcardProgress?: FlashcardProgressMap
): Promise<CloudSyncResult> {
  try {
    const profileUpsert = supabase.from('student_profiles').upsert(
      {
        user_id: userId,
        full_name: profile.name,
        nickname: profile.nickname,
        avatar_palette: profile.avatarPalette,
        avatar_pattern: profile.avatarPattern,
        avatar_path: profile.avatarPath ?? null,
        target_year: profile.targetYear,
        focus_subject: profile.focusSubject,
        daily_hours_goal: profile.dailyHoursGoal,
        daily_mcq_goal: profile.dailyMcqGoal,
        completed_hours_today: profile.completedHoursToday,
        completed_mcqs_today: profile.completedMcqsToday,
        completed_sessions: profile.completedSessions,
        streak_days: profile.streakDays,
        revised_chapter_ids: profile.revisedChapterIds,
      },
      { onConflict: 'user_id' }
    );

    const prefsUpsert = supabase.from('student_preferences').upsert(
      {
        user_id: userId,
        theme_accent: settings.themeAccent,
        language: settings.language,
        dark_mode: isDark,
        notifications: settings.notifications,
        privacy: settings.privacy,
      },
      { onConflict: 'user_id' }
    );

    const ops = [profileUpsert, prefsUpsert];

    if (flashcardProgress) {
      ops.push(
        supabase.from('study_progress').upsert(
          {
            user_id: userId,
            flashcard_progress: flashcardProgress,
          },
          { onConflict: 'user_id' }
        )
      );
    }

    const results = await Promise.all(ops);
    const firstErr = results.find((r) => r.error)?.error;

    if (firstErr) {
      if (isMissingSchemaError(firstErr)) {
        return {
          status: 'schema-pending',
          message:
            'Signed in, but cloud tables are not created yet. Run the SQL migration in Supabase SQL Editor.',
        };
      }
      return {
        status: 'error',
        message: formatSupabaseError(firstErr, 'Failed to sync profile to Supabase.'),
      };
    }

    return { status: 'synced', message: 'Profile & preferences synced to Supabase.' };
  } catch (err) {
    return {
      status: 'error',
      message: formatSupabaseError(err, 'Network error syncing profile.'),
    };
  }
}

export async function syncPlannerStateToCloud(
  userId: string,
  state: StudyPlannerState
): Promise<CloudSyncResult> {
  try {
    const setupRow = {
      user_id: userId,
      onboarding_completed: state.setup.onboardingCompleted,
      target_exam: state.setup.targetExam,
      target_exam_date: state.setup.targetExamDate,
      daily_hours: state.setup.dailyHours,
      coaching_timing: state.setup.coachingTiming,
      wake_time: state.setup.wakeTime,
      sleep_time: state.setup.sleepTime,
      syllabus_completion_pct: state.setup.syllabusCompletionPct,
      completed_chapter_ids: state.setup.completedChapterIds,
      weak_subjects: state.setup.weakSubjects,
      difficult_chapter_ids: state.setup.difficultChapterIds,
      lecture_backlog_count: state.setup.lectureBacklogCount,
      preferred_session_minutes: state.setup.preferredSessionMinutes,
      daily_revision_goal_minutes: state.setup.dailyRevisionGoalMinutes,
      daily_mcq_goal: state.setup.dailyMcqGoal,
      weekly_mock_preference: state.setup.weeklyMockPreference,
      study_preference: state.setup.studyPreference,
      weekly_targets: state.weeklyTargets,
    };

    const monthlyRow = {
      user_id: userId,
      month_key: state.monthlyPlan.monthKey,
      target_chapter_count: state.monthlyPlan.targetChapterCount,
      target_mcqs: state.monthlyPlan.targetMcqs,
      target_revisions: state.monthlyPlan.targetRevisions,
      target_mocks: state.monthlyPlan.targetMocks,
      weekly_focus_summary: state.monthlyPlan.weeklyFocusSummary,
      chapter_assignments: state.monthlyPlan.chapterAssignments,
      mocks: state.monthlyPlan.mocks,
      generated_by: state.monthlyPlan.generatedBy,
      generated_at: state.monthlyPlan.generatedAt,
    };

    const taskRows = state.tasks.map((t) => ({
      id: t.id,
      user_id: userId,
      title: t.title,
      subject: t.subject,
      category: t.category,
      task_date: t.date,
      duration_minutes: t.durationMinutes,
      completed: t.completed,
      priority: t.priority,
      chapter_id: t.chapterId ?? null,
      notes: t.notes ?? null,
      attachments: t.attachments ?? [],
      source: t.source,
    }));

    const goalRows = state.goals.map((g) => ({
      id: g.id,
      user_id: userId,
      kind: g.kind,
      title: g.title,
      target: g.target,
      unit: g.unit,
    }));

    const backlogRows = state.backlog.map((b) => ({
      id: b.id,
      user_id: userId,
      title: b.title,
      subject: b.subject,
      kind: b.kind,
      priority: b.priority,
      estimated_minutes: b.estimatedMinutes,
      due_date: b.dueDate,
      chapter_id: b.chapterId ?? null,
      completed: b.completed,
      attachments: b.attachments ?? [],
    }));

    const revisionRows = state.revisions.map((r) => ({
      id: r.id,
      user_id: userId,
      chapter_id: r.chapterId,
      title: r.title,
      subject: r.subject,
      stage: r.stage,
      next_revision_date: r.nextRevisionDate,
      last_revised_date: r.lastRevisedDate ?? null,
      is_weak_chapter: r.isWeakChapter,
      completed_count: r.completedCount,
    }));

    const progressMetaRow = {
      user_id: userId,
      ai_recommendations: state.recommendations,
      ai_plan_meta: state.aiPlanMeta,
    };

    const coreOps = await Promise.all([
      supabase.from('planner_settings').upsert(setupRow, { onConflict: 'user_id' }),
      supabase
        .from('monthly_plans')
        .upsert(monthlyRow, { onConflict: 'user_id,month_key' }),
      supabase.from('study_progress').upsert(progressMetaRow, { onConflict: 'user_id' }),
      taskRows.length > 0
        ? supabase.from('weekly_tasks').upsert(taskRows, { onConflict: 'id,user_id' })
        : Promise.resolve({ error: null }),
      goalRows.length > 0
        ? supabase.from('study_goals').upsert(goalRows, { onConflict: 'id,user_id' })
        : Promise.resolve({ error: null }),
      backlogRows.length > 0
        ? supabase.from('backlog_items').upsert(backlogRows, { onConflict: 'id,user_id' })
        : Promise.resolve({ error: null }),
      revisionRows.length > 0
        ? supabase
            .from('revision_entries')
            .upsert(revisionRows, { onConflict: 'id,user_id' })
        : Promise.resolve({ error: null }),
    ]);

    const firstErr = coreOps.find((r) => r.error)?.error;
    if (firstErr) {
      if (isMissingSchemaError(firstErr)) {
        return {
          status: 'schema-pending',
          message:
            'Planner changes saved locally. Run the SQL migration to sync planner tables to Supabase.',
        };
      }
      return {
        status: 'error',
        message: formatSupabaseError(firstErr, 'Failed to sync planner state to Supabase.'),
      };
    }

    // Reconcile deleted tasks / backlog items cleanly (and clean up stale Storage attachments)
    const activeTaskIds = new Set(state.tasks.map((t) => t.id));
    const activeBacklogIds = new Set(state.backlog.map((b) => b.id));

    const [remoteTaskIdsRes, remoteBacklogIdsRes] = await Promise.all([
      supabase.from('weekly_tasks').select('id, attachments').eq('user_id', userId),
      supabase.from('backlog_items').select('id, attachments').eq('user_id', userId),
    ]);

    const staleTasks = (remoteTaskIdsRes.data ?? []).filter(
      (r) => !activeTaskIds.has(r.id as string)
    );
    const staleBacklogs = (remoteBacklogIdsRes.data ?? []).filter(
      (r) => !activeBacklogIds.has(r.id as string)
    );
    const staleTaskIds = staleTasks.map((r) => r.id as string);
    const staleBacklogIds = staleBacklogs.map((r) => r.id as string);

    const staleStoragePaths: string[] = [
      ...staleTasks.flatMap((r) => normalizeAttachments(r.attachments).map((a) => a.path)),
      ...staleBacklogs.flatMap((r) => normalizeAttachments(r.attachments).map((a) => a.path)),
    ];

    if (staleTaskIds.length > 0) {
      await supabase
        .from('weekly_tasks')
        .delete()
        .eq('user_id', userId)
        .in('id', staleTaskIds);
    }
    if (staleBacklogIds.length > 0) {
      await supabase
        .from('backlog_items')
        .delete()
        .eq('user_id', userId)
        .in('id', staleBacklogIds);
    }
    if (staleStoragePaths.length > 0) {
      await deletePrivateFiles(userId, staleStoragePaths);
    }

    return {
      status: 'synced',
      message: 'AI Study Planner state synced to Supabase.',
    };
  } catch (err) {
    return {
      status: 'error',
      message: formatSupabaseError(err, 'Network error syncing planner state.'),
    };
  }
}

// ============================================================================
// EXPLICIT CRUD OPERATIONS (LOAD, CREATE, UPDATE, DELETE)
// ============================================================================

function handleCrudError<T = void>(err: unknown, fallback: string): CrudResult<T> {
  const errObj = err as { code?: string; message?: string } | null | undefined;
  if (isMissingSchemaError(errObj)) {
    return {
      ok: false,
      schemaPending: true,
      error: 'Database table not created yet. Run the SQL migration in Supabase SQL Editor.',
    };
  }
  return {
    ok: false,
    error: formatSupabaseError(err, fallback),
  };
}

export async function updateProfileAvatarPath(
  userId: string,
  avatarPath: string | null
): Promise<CrudResult<string | null>> {
  try {
    const { error } = await supabase.from('student_profiles').upsert(
      {
        user_id: userId,
        avatar_path: avatarPath,
      },
      { onConflict: 'user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to save profile avatar.');
    return { ok: true, data: avatarPath };
  } catch (err) {
    return handleCrudError(err, 'Network error saving profile avatar.');
  }
}

// --- Weekly Tasks CRUD ---

export async function loadWeeklyTasks(userId: string): Promise<CrudResult<PlannerTask[]>> {
  try {
    const { data, error } = await supabase
      .from('weekly_tasks')
      .select('*')
      .eq('user_id', userId)
      .order('task_date', { ascending: true });
    if (error) return handleCrudError(error, 'Failed to load weekly tasks.');
    return {
      ok: true,
      data: (data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        subject: row.subject,
        category: row.category,
        date: row.task_date,
        durationMinutes: Number(row.duration_minutes),
        completed: Boolean(row.completed),
        priority: row.priority,
        chapterId: row.chapter_id ?? undefined,
        notes: row.notes ?? undefined,
        attachments: normalizeAttachments(row.attachments),
        source: row.source,
      })),
    };
  } catch (err) {
    return handleCrudError(err, 'Network error loading weekly tasks.');
  }
}

export async function createWeeklyTask(
  userId: string,
  task: PlannerTask
): Promise<CrudResult<PlannerTask>> {
  try {
    const { error } = await supabase.from('weekly_tasks').upsert(
      {
        id: task.id,
        user_id: userId,
        title: task.title,
        subject: task.subject,
        category: task.category,
        task_date: task.date,
        duration_minutes: task.durationMinutes,
        completed: task.completed,
        priority: task.priority,
        chapter_id: task.chapterId ?? null,
        notes: task.notes ?? null,
        attachments: task.attachments ?? [],
        source: task.source,
      },
      { onConflict: 'id,user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to save study task.');
    return { ok: true, data: task };
  } catch (err) {
    return handleCrudError(err, 'Network error saving study task.');
  }
}

export async function updateWeeklyTask(
  userId: string,
  taskId: string,
  patch: Partial<PlannerTask>
): Promise<CrudResult> {
  try {
    const updatePayload: Record<string, unknown> = {};
    if (patch.title !== undefined) updatePayload.title = patch.title;
    if (patch.subject !== undefined) updatePayload.subject = patch.subject;
    if (patch.category !== undefined) updatePayload.category = patch.category;
    if (patch.date !== undefined) updatePayload.task_date = patch.date;
    if (patch.durationMinutes !== undefined)
      updatePayload.duration_minutes = patch.durationMinutes;
    if (patch.completed !== undefined) updatePayload.completed = patch.completed;
    if (patch.priority !== undefined) updatePayload.priority = patch.priority;
    if (patch.notes !== undefined) updatePayload.notes = patch.notes ?? null;
    if (patch.attachments !== undefined) updatePayload.attachments = patch.attachments;

    const { error } = await supabase
      .from('weekly_tasks')
      .update(updatePayload)
      .eq('user_id', userId)
      .eq('id', taskId);
    if (error) return handleCrudError(error, 'Failed to update study task.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error updating study task.');
  }
}

export async function deleteWeeklyTask(
  userId: string,
  taskId: string,
  attachmentPaths?: string[]
): Promise<CrudResult> {
  try {
    let pathsToDelete = attachmentPaths ?? [];
    if (pathsToDelete.length === 0) {
      const { data: existing } = await supabase
        .from('weekly_tasks')
        .select('attachments')
        .eq('user_id', userId)
        .eq('id', taskId)
        .maybeSingle();
      if (existing) {
        pathsToDelete = normalizeAttachments(existing.attachments).map((a) => a.path);
      }
    }

    const { error } = await supabase
      .from('weekly_tasks')
      .delete()
      .eq('user_id', userId)
      .eq('id', taskId);
    if (error) return handleCrudError(error, 'Failed to delete study task.');

    if (pathsToDelete.length > 0) {
      await deletePrivateFiles(userId, pathsToDelete);
    }
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error deleting study task.');
  }
}

// --- Backlog Items CRUD ---

export async function loadBacklogItems(userId: string): Promise<CrudResult<BacklogItem[]>> {
  try {
    const { data, error } = await supabase
      .from('backlog_items')
      .select('*')
      .eq('user_id', userId)
      .order('due_date', { ascending: true });
    if (error) return handleCrudError(error, 'Failed to load backlog items.');
    return {
      ok: true,
      data: (data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        subject: row.subject,
        kind: row.kind,
        priority: row.priority,
        estimatedMinutes: Number(row.estimated_minutes),
        dueDate: row.due_date,
        chapterId: row.chapter_id ?? undefined,
        completed: Boolean(row.completed),
        attachments: normalizeAttachments(row.attachments),
      })),
    };
  } catch (err) {
    return handleCrudError(err, 'Network error loading backlog items.');
  }
}

export async function createBacklogItem(
  userId: string,
  item: BacklogItem
): Promise<CrudResult<BacklogItem>> {
  try {
    const { error } = await supabase.from('backlog_items').upsert(
      {
        id: item.id,
        user_id: userId,
        title: item.title,
        subject: item.subject,
        kind: item.kind,
        priority: item.priority,
        estimated_minutes: item.estimatedMinutes,
        due_date: item.dueDate,
        chapter_id: item.chapterId ?? null,
        completed: item.completed,
        attachments: item.attachments ?? [],
      },
      { onConflict: 'id,user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to create backlog item.');
    return { ok: true, data: item };
  } catch (err) {
    return handleCrudError(err, 'Network error creating backlog item.');
  }
}

export async function updateBacklogItem(
  userId: string,
  itemId: string,
  patch: Partial<BacklogItem>
): Promise<CrudResult> {
  try {
    const updatePayload: Record<string, unknown> = {};
    if (patch.completed !== undefined) updatePayload.completed = patch.completed;
    if (patch.priority !== undefined) updatePayload.priority = patch.priority;
    if (patch.dueDate !== undefined) updatePayload.due_date = patch.dueDate;
    if (patch.title !== undefined) updatePayload.title = patch.title;
    if (patch.attachments !== undefined) updatePayload.attachments = patch.attachments;

    const { error } = await supabase
      .from('backlog_items')
      .update(updatePayload)
      .eq('user_id', userId)
      .eq('id', itemId);
    if (error) return handleCrudError(error, 'Failed to update backlog item.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error updating backlog item.');
  }
}

export async function deleteBacklogItem(
  userId: string,
  itemId: string,
  attachmentPaths?: string[]
): Promise<CrudResult> {
  try {
    let pathsToDelete = attachmentPaths ?? [];
    if (pathsToDelete.length === 0) {
      const { data: existing } = await supabase
        .from('backlog_items')
        .select('attachments')
        .eq('user_id', userId)
        .eq('id', itemId)
        .maybeSingle();
      if (existing) {
        pathsToDelete = normalizeAttachments(existing.attachments).map((a) => a.path);
      }
    }

    const { error } = await supabase
      .from('backlog_items')
      .delete()
      .eq('user_id', userId)
      .eq('id', itemId);
    if (error) return handleCrudError(error, 'Failed to delete backlog item.');

    if (pathsToDelete.length > 0) {
      await deletePrivateFiles(userId, pathsToDelete);
    }
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error deleting backlog item.');
  }
}

// --- Study Goals & Revision Entries CRUD ---

export async function upsertStudyGoal(userId: string, goal: StudyGoalItem): Promise<CrudResult> {
  try {
    const { error } = await supabase.from('study_goals').upsert(
      {
        id: goal.id,
        user_id: userId,
        kind: goal.kind,
        title: goal.title,
        target: goal.target,
        unit: goal.unit,
      },
      { onConflict: 'id,user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to update study goal.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error updating study goal.');
  }
}

export async function upsertRevisionEntry(
  userId: string,
  entry: RevisionEntry
): Promise<CrudResult> {
  try {
    const { error } = await supabase.from('revision_entries').upsert(
      {
        id: entry.id,
        user_id: userId,
        chapter_id: entry.chapterId,
        title: entry.title,
        subject: entry.subject,
        stage: entry.stage,
        next_revision_date: entry.nextRevisionDate,
        last_revised_date: entry.lastRevisedDate ?? null,
        is_weak_chapter: entry.isWeakChapter,
        completed_count: entry.completedCount,
      },
      { onConflict: 'id,user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to save revision entry.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error saving revision entry.');
  }
}

// --- Community Posts CRUD (user-owned Doubt / Discussion / Concept Note posts) ---

export async function loadUserCommunityPosts(
  userId: string
): Promise<CrudResult<CommunityPost[]>> {
  try {
    const { data, error } = await supabase
      .from('community_posts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at_ms', { ascending: false });
    if (error) return handleCrudError(error, 'Failed to load community posts.');
    return {
      ok: true,
      data: (data ?? []).map((row) => ({
        id: row.id,
        subject: row.subject,
        topic: row.topic,
        kind: row.kind,
        title: row.title,
        body: row.body,
        authorHandle: row.author_handle,
        authorPalette: Number(row.author_palette ?? 0),
        authorPattern: Number(row.author_pattern ?? 0),
        isCurrentUser: true,
        createdAt: Number(row.created_at_ms),
        upvotes: Number(row.upvotes ?? 1),
        upvotedByMe: Boolean(row.upvoted_by_me),
        attachments: normalizeAttachments(row.attachments),
        replies: Array.isArray(row.replies)
          ? (row.replies as CommunityReply[]).map((rep) => ({
              ...rep,
              attachments: normalizeAttachments(rep.attachments),
            }))
          : [],
      })),
    };
  } catch (err) {
    return handleCrudError(err, 'Network error loading community posts.');
  }
}

export async function createCommunityPostRecord(
  userId: string,
  post: CommunityPost
): Promise<CrudResult<CommunityPost>> {
  try {
    const { error } = await supabase.from('community_posts').upsert(
      {
        id: post.id,
        user_id: userId,
        subject: post.subject,
        topic: post.topic,
        kind: post.kind,
        title: post.title,
        body: post.body,
        author_handle: post.authorHandle,
        author_palette: post.authorPalette,
        author_pattern: post.authorPattern,
        upvotes: post.upvotes,
        upvoted_by_me: Boolean(post.upvotedByMe),
        attachments: post.attachments ?? [],
        replies: post.replies,
        created_at_ms: post.createdAt,
      },
      { onConflict: 'id,user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to save community post.');
    return { ok: true, data: post };
  } catch (err) {
    return handleCrudError(err, 'Network error saving community post.');
  }
}

export async function updateCommunityPostRecord(
  userId: string,
  postId: string,
  patch: Pick<Partial<CommunityPost>, 'upvotes' | 'upvotedByMe' | 'replies' | 'attachments'>
): Promise<CrudResult> {
  try {
    const updatePayload: Record<string, unknown> = {};
    if (patch.upvotes !== undefined) updatePayload.upvotes = patch.upvotes;
    if (patch.upvotedByMe !== undefined) updatePayload.upvoted_by_me = patch.upvotedByMe;
    if (patch.replies !== undefined) updatePayload.replies = patch.replies;
    if (patch.attachments !== undefined) updatePayload.attachments = patch.attachments;

    const { error } = await supabase
      .from('community_posts')
      .update(updatePayload)
      .eq('user_id', userId)
      .eq('id', postId);
    if (error) return handleCrudError(error, 'Failed to update community post.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error updating community post.');
  }
}

export async function deleteCommunityPostRecord(
  userId: string,
  postId: string,
  attachmentPaths?: string[]
): Promise<CrudResult> {
  try {
    let pathsToDelete = attachmentPaths ?? [];
    if (pathsToDelete.length === 0) {
      const { data: existing } = await supabase
        .from('community_posts')
        .select('attachments, replies')
        .eq('user_id', userId)
        .eq('id', postId)
        .maybeSingle();
      if (existing) {
        pathsToDelete = collectCommunityAttachmentPaths({
          attachments: normalizeAttachments(existing.attachments),
          replies: Array.isArray(existing.replies)
            ? (existing.replies as CommunityReply[])
            : [],
        });
      }
    }

    const { error } = await supabase
      .from('community_posts')
      .delete()
      .eq('user_id', userId)
      .eq('id', postId);
    if (error) return handleCrudError(error, 'Failed to delete community post.');

    if (pathsToDelete.length > 0) {
      await deletePrivateFiles(userId, pathsToDelete);
    }
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error deleting community post.');
  }
}

// --- Student Rewards, Subscription & Reported Posts State ---

export interface CloudRewardsSnapshot {
  competitionProgress?: CompetitionProgressState;
  subscriptionState?: StudentSubscriptionState;
  rewardClaims?: RewardClaimRecord[];
  reportedPostIds?: string[];
}

export async function loadRewardsState(
  userId: string
): Promise<CrudResult<CloudRewardsSnapshot | null>> {
  try {
    const { data, error } = await supabase
      .from('student_rewards_state')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return handleCrudError(error, 'Failed to load rewards state.');
    if (!data) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        competitionProgress: data.competition_progress as CompetitionProgressState,
        subscriptionState: data.subscription_state as StudentSubscriptionState,
        rewardClaims: Array.isArray(data.reward_claims)
          ? (data.reward_claims as RewardClaimRecord[])
          : undefined,
        reportedPostIds: Array.isArray(data.reported_post_ids)
          ? (data.reported_post_ids as string[])
          : undefined,
      },
    };
  } catch (err) {
    return handleCrudError(err, 'Network error loading rewards state.');
  }
}

export async function upsertRewardsState(
  userId: string,
  payload: Required<CloudRewardsSnapshot>
): Promise<CrudResult> {
  try {
    const { error } = await supabase.from('student_rewards_state').upsert(
      {
        user_id: userId,
        competition_progress: payload.competitionProgress,
        subscription_state: payload.subscriptionState,
        reward_claims: payload.rewardClaims,
        reported_post_ids: payload.reportedPostIds,
      },
      { onConflict: 'user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to save rewards state.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error saving rewards state.');
  }
}

export async function syncReportedPostsState(
  userId: string,
  reportedPostIds: string[]
): Promise<CrudResult> {
  try {
    const { data: existing, error: selectErr } = await supabase
      .from('student_rewards_state')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();

    if (selectErr) {
      return handleCrudError(selectErr, 'Failed to check reported posts state.');
    }

    if (existing) {
      const { error } = await supabase
        .from('student_rewards_state')
        .update({ reported_post_ids: reportedPostIds })
        .eq('user_id', userId);
      if (error) return handleCrudError(error, 'Failed to save reported posts state.');
      return { ok: true };
    }

    const { error } = await supabase.from('student_rewards_state').insert({
      user_id: userId,
      competition_progress: {},
      subscription_state: {},
      reward_claims: [],
      reported_post_ids: reportedPostIds,
    });
    if (error) return handleCrudError(error, 'Failed to initialize reported posts state.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error saving reported posts state.');
  }
}

// --- Support Submissions CRUD ---

export async function loadSupportSubmissions(
  userId: string
): Promise<CrudResult<SupportSubmission[]>> {
  try {
    const { data, error } = await supabase
      .from('support_submissions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at_ms', { ascending: false });
    if (error) return handleCrudError(error, 'Failed to load support history.');
    return {
      ok: true,
      data: (data ?? []).map((row) => ({
        id: row.id,
        type: row.submission_type,
        subject: row.subject,
        message: row.message,
        createdAt: Number(row.created_at_ms),
        attachments: normalizeAttachments(row.attachments),
      })),
    };
  } catch (err) {
    return handleCrudError(err, 'Network error loading support history.');
  }
}

export async function createSupportSubmission(
  userId: string,
  item: SupportSubmission
): Promise<CrudResult<SupportSubmission>> {
  try {
    const { error } = await supabase.from('support_submissions').insert({
      id: item.id,
      user_id: userId,
      submission_type: item.type,
      subject: item.subject,
      message: item.message,
      created_at_ms: item.createdAt,
      attachments: item.attachments ?? [],
    });
    if (error) return handleCrudError(error, 'Failed to submit support message.');
    return { ok: true, data: item };
  } catch (err) {
    return handleCrudError(err, 'Network error submitting support message.');
  }
}

export async function updateSupportSubmissionAttachments(
  userId: string,
  submissionId: string,
  attachments: StoredAttachment[]
): Promise<CrudResult> {
  try {
    const { error } = await supabase
      .from('support_submissions')
      .update({ attachments })
      .eq('user_id', userId)
      .eq('id', submissionId);
    if (error) return handleCrudError(error, 'Failed to update support attachments.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error updating support attachments.');
  }
}

export async function deleteSupportSubmission(
  userId: string,
  submissionId: string,
  attachmentPaths?: string[]
): Promise<CrudResult> {
  try {
    let pathsToDelete = attachmentPaths ?? [];
    if (pathsToDelete.length === 0) {
      const { data: existing } = await supabase
        .from('support_submissions')
        .select('attachments')
        .eq('user_id', userId)
        .eq('id', submissionId)
        .maybeSingle();
      if (existing) {
        pathsToDelete = normalizeAttachments(existing.attachments).map((a) => a.path);
      }
    }

    const { error } = await supabase
      .from('support_submissions')
      .delete()
      .eq('user_id', userId)
      .eq('id', submissionId);
    if (error) return handleCrudError(error, 'Failed to delete support submission.');

    if (pathsToDelete.length > 0) {
      await deletePrivateFiles(userId, pathsToDelete);
    }
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error deleting support submission.');
  }
}

// --- Study Notes CRUD (Session Intentions & File Attachments) ---

export async function loadStudyNotes(userId: string): Promise<CrudResult<StudyNoteItem[]>> {
  try {
    const { data, error } = await supabase
      .from('study_notes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at_ms', { ascending: false });
    if (error) return handleCrudError(error, 'Failed to load study notes.');
    return {
      ok: true,
      data: (data ?? []).map((row) => ({
        id: row.id,
        subject: row.subject,
        content: row.content,
        attachments: normalizeAttachments(row.attachments),
        createdAt: Number(row.created_at_ms),
      })),
    };
  } catch (err) {
    return handleCrudError(err, 'Network error loading study notes.');
  }
}

export async function createStudyNote(
  userId: string,
  note: StudyNoteItem
): Promise<CrudResult<StudyNoteItem>> {
  try {
    const { error } = await supabase.from('study_notes').upsert(
      {
        id: note.id,
        user_id: userId,
        subject: note.subject,
        content: note.content,
        attachments: note.attachments ?? [],
        created_at_ms: note.createdAt,
      },
      { onConflict: 'id,user_id' }
    );
    if (error) return handleCrudError(error, 'Failed to save study note.');
    return { ok: true, data: note };
  } catch (err) {
    return handleCrudError(err, 'Network error saving study note.');
  }
}

export async function updateStudyNote(
  userId: string,
  noteId: string,
  patch: Partial<Pick<StudyNoteItem, 'content' | 'attachments'>>
): Promise<CrudResult> {
  try {
    const updatePayload: Record<string, unknown> = {};
    if (patch.content !== undefined) updatePayload.content = patch.content;
    if (patch.attachments !== undefined) updatePayload.attachments = patch.attachments;

    const { error } = await supabase
      .from('study_notes')
      .update(updatePayload)
      .eq('user_id', userId)
      .eq('id', noteId);
    if (error) return handleCrudError(error, 'Failed to update study note.');
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error updating study note.');
  }
}

export async function deleteStudyNote(
  userId: string,
  noteId: string,
  attachmentPaths?: string[]
): Promise<CrudResult> {
  try {
    let pathsToDelete = attachmentPaths ?? [];
    if (pathsToDelete.length === 0) {
      const { data: existing } = await supabase
        .from('study_notes')
        .select('attachments')
        .eq('user_id', userId)
        .eq('id', noteId)
        .maybeSingle();
      if (existing) {
        pathsToDelete = normalizeAttachments(existing.attachments).map((a) => a.path);
      }
    }

    const { error } = await supabase
      .from('study_notes')
      .delete()
      .eq('user_id', userId)
      .eq('id', noteId);
    if (error) return handleCrudError(error, 'Failed to delete study note.');

    if (pathsToDelete.length > 0) {
      await deletePrivateFiles(userId, pathsToDelete);
    }
    return { ok: true };
  } catch (err) {
    return handleCrudError(err, 'Network error deleting study note.');
  }
}

// --- AI Usage Records (RLS Read-Only Client Query) ---

export async function loadAiUsageRecords(
  userId: string,
  monthKey: string
): Promise<CrudResult<{ summary: AiUsageLedgerSummary; records: AiUsageRecordRow[] }>> {
  try {
    const [recordsRes, budgetRes] = await Promise.all([
      supabase
        .from('ai_usage_records')
        .select(
          'id, user_id, month_key, action_type, model, input_tokens, output_tokens, estimated_cost_inr, fingerprint, cached, created_at'
        )
        .eq('user_id', userId)
        .eq('month_key', monthKey)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('ai_monthly_budgets')
        .select('monthly_budget_inr, total_cost_inr, total_api_calls')
        .eq('user_id', userId)
        .eq('month_key', monthKey)
        .maybeSingle(),
    ]);

    const firstErr = recordsRes.error || budgetRes.error;
    if (firstErr) {
      return handleCrudError(firstErr, 'Failed to load AI usage records.');
    }

    const countsByAction: Record<AiPlannerActionType, number> = {
      monthly_plan: 0,
      weekly_plan: 0,
      backlog_revision_strategy: 0,
      progress_insights: 0,
      smart_replan: 0,
    };
    let inputTokens = 0;
    let outputTokens = 0;
    let totalCostInr = 0;
    let apiCalls = 0;

    const records: AiUsageRecordRow[] = (recordsRes.data ?? []).map((row) => {
      const action = row.action_type as AiPlannerActionType;
      if (action in countsByAction) {
        countsByAction[action] += 1;
      }
      inputTokens += Number(row.input_tokens ?? 0);
      outputTokens += Number(row.output_tokens ?? 0);
      totalCostInr += Number(row.estimated_cost_inr ?? 0);
      apiCalls += 1;
      return {
        id: String(row.id),
        user_id: String(row.user_id),
        month_key: String(row.month_key),
        action_type: action,
        model: String(row.model),
        input_tokens: Number(row.input_tokens ?? 0),
        output_tokens: Number(row.output_tokens ?? 0),
        estimated_cost_inr: Number(row.estimated_cost_inr ?? 0),
        fingerprint: row.fingerprint ? String(row.fingerprint) : null,
        cached: Boolean(row.cached),
        created_at: String(row.created_at),
      };
    });

    const monthlyBudgetInr = Math.min(
      5.0,
      Math.max(0, Number(budgetRes.data?.monthly_budget_inr ?? 5.0))
    );
    const estimatedCostInr = Number(
      Math.max(Number(budgetRes.data?.total_cost_inr ?? 0), totalCostInr).toFixed(6)
    );

    const summary: AiUsageLedgerSummary = {
      monthKey,
      geminiConfigured: true,
      model: records[0]?.model || 'gemini-3.5-flash-lite',
      monthlyBudgetInr,
      inputTokens,
      outputTokens,
      apiCalls,
      estimatedCostInr,
      remainingBudgetInr: Number(
        Math.max(0, monthlyBudgetInr - estimatedCostInr).toFixed(6)
      ),
      countsByAction,
      limitsByAction: {
        monthly_plan: 1,
        weekly_plan: 4,
        backlog_revision_strategy: 3,
        progress_insights: 3,
        smart_replan: 3,
      },
      records,
    };

    return { ok: true, data: { summary, records } };
  } catch (err) {
    return handleCrudError(err, 'Network error loading AI usage records.');
  }
}


