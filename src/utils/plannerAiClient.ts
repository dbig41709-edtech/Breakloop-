import { addDaysIso, NEET_SYLLABUS_CATALOG } from '../data/neetPlannerSyllabus';
import { SUPABASE_PUBLISHABLE_KEY } from '../lib/supabaseClient';
import type { NeetSubject } from '../types/community';
import type {
  AiPlannerActionType,
  AiRecommendationCard,
  AiUsageLedgerSummary,
  MonthlyTargetPlan,
  PlannerTask,
  PlannerTaskCategory,
  SmartReplanProposal,
  StudyPlannerState,
  TaskPriority,
} from '../types/planner';
import {
  computePlannerAnalytics,
  getDaysRemainingUntilExam,
} from './plannerEngine';

const PLANNER_API_BASE =
  (import.meta.env.VITE_PLANNER_API_BASE as string | undefined)?.trim().replace(/\/+$/, '') ||
  '/api/planner';

const CLIENT_TIMEOUT_MS = 25_000;
const clientInFlightMap = new Map<string, Promise<RawPlannerApiResponse>>();

function buildApiHeaders(accessToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  if (PLANNER_API_BASE.includes('.supabase.co')) {
    headers.apikey = SUPABASE_PUBLISHABLE_KEY;
  }
  return headers;
}

export interface PlannerAiCallResult<T> {
  ok: boolean;
  source: 'gemini' | 'unavailable';
  cached?: boolean;
  costInr?: number;
  data?: T;
  usage?: AiUsageLedgerSummary;
  usageRecordSaved?: boolean;
  usageRecordWarning?: string;
  errorCode?: string;
  message?: string;
}

interface RawPlannerApiResponse {
  ok: boolean;
  source?: 'gemini';
  model?: string;
  cached?: boolean;
  costInr?: number;
  data?: unknown;
  usage?: AiUsageLedgerSummary;
  usageRecordSaved?: boolean;
  usageRecordWarning?: string;
  errorCode?: string;
  message?: string;
}

export async function fetchPlannerAiStatus(
  monthKey: string,
  accessToken?: string
): Promise<AiUsageLedgerSummary | null> {
  if (!accessToken) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(
      `${PLANNER_API_BASE}/status?monthKey=${encodeURIComponent(monthKey)}`,
      {
        headers: buildApiHeaders(accessToken),
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; usage?: AiUsageLedgerSummary };
    return json.usage ?? null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function buildCompactMonthlyContext(state: StudyPlannerState) {
  const remainingChapters = NEET_SYLLABUS_CATALOG.filter(
    (c) => !state.setup.completedChapterIds.includes(c.id)
  )
    .slice(0, 14)
    .map((c) => ({ id: c.id, subj: c.subject[0], title: c.title }));

  const doneCount = state.monthlyPlan.chapterAssignments.filter(
    (a) => a.status === 'completed'
  ).length;

  return {
    exam: state.setup.targetExam,
    examDate: state.setup.targetExamDate,
    daysLeft: getDaysRemainingUntilExam(state.setup.targetExamDate),
    dailyHrs: state.setup.dailyHours,
    coaching: state.setup.coachingTiming,
    wakeSleep: `${state.setup.wakeTime}-${state.setup.sleepTime}`,
    pref: state.setup.studyPreference,
    syllabusPct: state.setup.syllabusCompletionPct,
    weakSubj: state.setup.weakSubjects,
    diffChaps: state.setup.difficultChapterIds.slice(0, 6),
    backlogCnt: state.backlog.filter((b) => !b.completed).length,
    lectureBacklog: state.setup.lectureBacklogCount,
    revGoalMin: state.setup.dailyRevisionGoalMinutes,
    dailyMcqGoal: state.setup.dailyMcqGoal,
    mockPref: state.setup.weeklyMockPreference,
    prevChapsDone: doneCount,
    targetChaps: state.monthlyPlan.targetChapterCount,
    targetMcqs: state.monthlyPlan.targetMcqs,
    mocks: state.monthlyPlan.targetMocks,
    candidates: remainingChapters,
  };
}

export function buildCompactWeeklyContext(
  state: StudyPlannerState,
  weekStartIso: string
) {
  const analytics = computePlannerAnalytics(state, weekStartIso);
  const pendingChapters = state.monthlyPlan.chapterAssignments
    .filter((a) => a.status !== 'completed')
    .slice(0, 6)
    .map((a) => {
      const ch = NEET_SYLLABUS_CATALOG.find((c) => c.id === a.chapterId);
      return ch ? `${ch.subject}:${ch.title}` : a.chapterId;
    });

  return {
    weekStart: weekStartIso,
    daysLeft: getDaysRemainingUntilExam(state.setup.targetExamDate),
    dailyHrs: state.setup.dailyHours,
    coaching: state.setup.coachingTiming,
    wakeSleep: `${state.setup.wakeTime}-${state.setup.sleepTime}`,
    sessionMin: state.setup.preferredSessionMinutes,
    pref: state.setup.studyPreference,
    syllabusPct: state.setup.syllabusCompletionPct,
    weakSubj: state.setup.weakSubjects,
    dailyMcqGoal: state.setup.dailyMcqGoal,
    revMin: state.setup.dailyRevisionGoalMinutes,
    mockPref: state.setup.weeklyMockPreference,
    weeklyTargets: state.weeklyTargets,
    backlogTop: state.backlog
      .filter((b) => !b.completed)
      .slice(0, 5)
      .map((b) => `${b.subject}:${b.kind}:${b.priority}:${b.title}`),
    dueRevs: state.revisions
      .slice(0, 4)
      .map((r) => `${r.subject}:stage${r.stage}${r.isWeakChapter ? ':weak' : ''}:${r.title}`),
    monthChaps: pendingChapters,
    prevActualHrs: analytics.actualWeekHours,
    prevPlannedHrs: analytics.plannedWeekHours,
  };
}

export function buildCompactBacklogRevisionContext(state: StudyPlannerState) {
  return {
    daysLeft: getDaysRemainingUntilExam(state.setup.targetExamDate),
    dailyHrs: state.setup.dailyHours,
    coaching: state.setup.coachingTiming,
    revMin: state.setup.dailyRevisionGoalMinutes,
    weakSubj: state.setup.weakSubjects,
    diffChaps: state.setup.difficultChapterIds.slice(0, 6),
    pendingBacklog: state.backlog
      .filter((b) => !b.completed)
      .slice(0, 8)
      .map((b) => ({
        s: b.subject[0],
        k: b.kind,
        p: b.priority[0],
        m: b.estimatedMinutes,
        due: b.dueDate,
        t: b.title,
      })),
    revisions: state.revisions.slice(0, 6).map((r) => ({
      s: r.subject[0],
      st: r.stage,
      wk: r.isWeakChapter,
      next: r.nextRevisionDate,
      t: r.title,
    })),
  };
}

export function buildCompactAnalyticsContext(
  state: StudyPlannerState,
  weekStartIso: string
) {
  const a = computePlannerAnalytics(state, weekStartIso);
  return {
    daysLeft: getDaysRemainingUntilExam(state.setup.targetExamDate),
    dailyHrsGoal: state.setup.dailyHours,
    dailyMcqGoal: state.setup.dailyMcqGoal,
    syllabusPct: state.setup.syllabusCompletionPct,
    plannedWeekHrs: a.plannedWeekHours,
    actualWeekHrs: a.actualWeekHours,
    monthlyPct: a.monthlyCompletionPct,
    backlogClearedPct: a.backlogReductionPct,
    revConsistencyPct: a.revisionConsistencyPct,
    weakSubj: state.setup.weakSubjects,
    subjects: a.subjectStats.map((s) => ({
      s: s.subject,
      pct: s.pct,
      chDone: s.chaptersDone,
      chTotal: s.chaptersTotal,
    })),
  };
}

export function buildCompactReplanContext(
  state: StudyPlannerState,
  weekStartIso: string,
  todayIso: string
) {
  const weekEndIso = addDaysIso(weekStartIso, 6);
  const incomplete = state.tasks
    .filter((t) => !t.completed && t.category !== 'break' && t.date <= weekEndIso)
    .slice(0, 12)
    .map((t) => ({
      id: t.id,
      s: t.subject[0],
      c: t.category,
      p: t.priority,
      d: t.date,
      m: t.durationMinutes,
      t: t.title,
    }));
  return {
    today: todayIso,
    weekStart: weekStartIso,
    daysLeft: getDaysRemainingUntilExam(state.setup.targetExamDate),
    dailyHrs: state.setup.dailyHours,
    coaching: state.setup.coachingTiming,
    revMin: state.setup.dailyRevisionGoalMinutes,
    weakSubj: state.setup.weakSubjects,
    incomplete,
  };
}

async function postAiPlannerAction(
  monthKey: string,
  actionType: AiPlannerActionType,
  compactContext: Record<string, unknown>,
  accessToken?: string
): Promise<RawPlannerApiResponse> {
  if (!accessToken) {
    return {
      ok: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Please sign in with your BreakLoop account to use Gemini AI.',
    };
  }

  const dedupeKey = `${monthKey}:${actionType}:${JSON.stringify(compactContext)}`;
  const existing = clientInFlightMap.get(dedupeKey);
  if (existing) {
    return existing;
  }

  const reqPromise = (async (): Promise<RawPlannerApiResponse> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
    try {
      const res = await fetch(`${PLANNER_API_BASE}/ai`, {
        method: 'POST',
        headers: buildApiHeaders(accessToken),
        body: JSON.stringify({ monthKey, actionType, compactContext }),
        signal: controller.signal,
      });

      const parsed = (await res.json()) as RawPlannerApiResponse;
      if (!res.ok && parsed.ok !== false) {
        return {
          ok: false,
          errorCode: 'UPSTREAM_ERROR',
          message: `Server returned status ${res.status}.`,
        };
      }
      return parsed;
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        errorCode: isAbort ? 'UPSTREAM_TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Gemini AI request timed out. Please retry.'
          : 'Network error reaching the AI planner endpoint.',
      };
    } finally {
      window.clearTimeout(timer);
      clientInFlightMap.delete(dedupeKey);
    }
  })();

  clientInFlightMap.set(dedupeKey, reqPromise);
  return reqPromise;
}

function normalizeSubject(raw: unknown): NeetSubject {
  const str = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (str.startsWith('phy')) return 'Physics';
  if (str.startsWith('che')) return 'Chemistry';
  if (str.startsWith('bio')) return 'Biology';
  return 'Strategy';
}

function normalizeCategory(raw: unknown): PlannerTaskCategory {
  const str = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (str.includes('mock')) return 'mock';
  if (str.includes('rev')) return 'revision';
  if (str.includes('pyq')) return 'pyq';
  if (str.includes('dpp') || str.includes('practice') || str.includes('mcq')) return 'dpp';
  if (str.includes('ncert')) return 'ncert';
  if (str.includes('lec') || str.includes('backlog')) return 'lecture';
  if (str.includes('break')) return 'break';
  return 'chapter';
}

function normalizePriority(raw: unknown): TaskPriority {
  const str = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (str.includes('high')) return 'high';
  if (str.includes('low')) return 'low';
  return 'medium';
}

export async function requestGeminiMonthlyPlan(
  state: StudyPlannerState,
  baseStartIso: string,
  accessToken?: string
): Promise<
  PlannerAiCallResult<{
    plan: MonthlyTargetPlan;
    recommendation: AiRecommendationCard;
  }>
> {
  const res = await postAiPlannerAction(
    state.monthlyPlan.monthKey,
    'monthly_plan',
    buildCompactMonthlyContext(state),
    accessToken
  );

  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: res.errorCode,
      message: res.message ?? 'Unable to generate AI monthly plan right now.',
    };
  }

  const payload = res.data as {
    weeklyFocusSummary?: string[];
    recommendedChapterIds?: string[];
    summary?: string;
    bullets?: string[];
  };

  if (
    !Array.isArray(payload.weeklyFocusSummary) ||
    payload.weeklyFocusSummary.length === 0 ||
    typeof payload.summary !== 'string' ||
    !payload.summary.trim()
  ) {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: 'INVALID_AI_RESPONSE',
      message: 'Received an incomplete monthly roadmap from Gemini. Please retry.',
    };
  }

  const validIds = (payload.recommendedChapterIds ?? []).filter((id) =>
    NEET_SYLLABUS_CATALOG.some((c) => c.id === id)
  );
  const chapterIds =
    validIds.length > 0
      ? validIds.slice(0, state.monthlyPlan.targetChapterCount)
      : state.monthlyPlan.chapterAssignments.map((a) => a.chapterId);

  const updatedPlan: MonthlyTargetPlan = {
    ...state.monthlyPlan,
    weeklyFocusSummary: payload.weeklyFocusSummary.slice(0, 4),
    chapterAssignments: chapterIds.map((chapterId, idx) => ({
      chapterId,
      weekNumber: ((idx % 4) + 1) as 1 | 2 | 3 | 4,
      status: 'planned',
      targetDate: addDaysIso(baseStartIso, idx * 4 + 2),
    })),
    generatedBy: 'gemini',
    generatedAt: Date.now(),
  };

  const recommendation: AiRecommendationCard = {
    id: `gem-mo-${Date.now().toString(36)}`,
    actionType: 'monthly_plan',
    title: 'Gemini Monthly NEET Roadmap',
    summary: payload.summary.trim(),
    bullets: Array.isArray(payload.bullets) ? payload.bullets.slice(0, 4) : [],
    source: 'gemini',
    model: res.model,
    createdAt: Date.now(),
    monthKey: state.monthlyPlan.monthKey,
  };

  return {
    ok: true,
    source: 'gemini',
    cached: res.cached,
    costInr: res.costInr,
    usage: res.usage,
    usageRecordSaved: res.usageRecordSaved,
    usageRecordWarning: res.usageRecordWarning,
    data: { plan: updatedPlan, recommendation },
  };
}

export async function requestGeminiWeeklyPlan(
  state: StudyPlannerState,
  weekStartIso: string,
  accessToken?: string
): Promise<
  PlannerAiCallResult<{
    tasks: PlannerTask[];
    recommendation: AiRecommendationCard;
  }>
> {
  const res = await postAiPlannerAction(
    state.monthlyPlan.monthKey,
    'weekly_plan',
    buildCompactWeeklyContext(state, weekStartIso),
    accessToken
  );

  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: res.errorCode,
      message: res.message ?? 'Unable to generate AI weekly plan right now.',
    };
  }

  const payload = res.data as {
    summary?: string;
    bullets?: string[];
    tasks?: Array<{
      title?: string;
      subject?: string;
      category?: string;
      dayOffset?: number;
      durationMinutes?: number;
      priority?: string;
    }>;
  };

  const stamp = Date.now().toString(36);
  const maxDailyMins = Math.max(120, Math.round(state.setup.dailyHours * 60));
  const allocatedMinsByDay: Record<number, number> = {};

  const parsedTasks: PlannerTask[] = [];
  for (const [idx, t] of (payload.tasks ?? []).slice(0, 14).entries()) {
    if (!t || typeof t.title !== 'string' || !t.title.trim()) continue;
    let dayOffset = Math.max(0, Math.min(6, Math.round(Number(t.dayOffset) || 0)));
    const durationMinutes = Math.max(15, Math.min(240, Math.round(Number(t.durationMinutes) || 50)));

    // Keep schedule realistic: shift overflow task to lightest day if adding exceeds dailyHours + 30m
    if ((allocatedMinsByDay[dayOffset] ?? 0) + durationMinutes > maxDailyMins + 30) {
      dayOffset = [0, 1, 2, 3, 4, 5, 6].sort(
        (a, b) => (allocatedMinsByDay[a] ?? 0) - (allocatedMinsByDay[b] ?? 0)
      )[0];
    }
    allocatedMinsByDay[dayOffset] = (allocatedMinsByDay[dayOffset] ?? 0) + durationMinutes;

    parsedTasks.push({
      id: `gem-wk-${stamp}-${idx}`,
      title: t.title.trim().slice(0, 110),
      subject: normalizeSubject(t.subject),
      category: normalizeCategory(t.category),
      date: addDaysIso(weekStartIso, dayOffset),
      durationMinutes,
      completed: false,
      priority: normalizePriority(t.priority),
      source: 'ai',
    });
  }

  if (parsedTasks.length === 0) {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: 'INVALID_AI_RESPONSE',
      message: 'Gemini returned no valid weekly tasks. Existing schedule kept unchanged.',
    };
  }

  const recommendation: AiRecommendationCard = {
    id: `gem-wk-rec-${stamp}`,
    actionType: 'weekly_plan',
    title: 'Gemini Weekly Study Plan',
    summary:
      typeof payload.summary === 'string' && payload.summary.trim()
        ? payload.summary.trim()
        : 'Personalized weekly study schedule generated by Gemini.',
    bullets: Array.isArray(payload.bullets) ? payload.bullets.slice(0, 4) : [],
    source: 'gemini',
    model: res.model,
    createdAt: Date.now(),
    monthKey: state.monthlyPlan.monthKey,
  };

  return {
    ok: true,
    source: 'gemini',
    cached: res.cached,
    costInr: res.costInr,
    usage: res.usage,
    usageRecordSaved: res.usageRecordSaved,
    usageRecordWarning: res.usageRecordWarning,
    data: { tasks: parsedTasks, recommendation },
  };
}

export async function requestGeminiRecommendation(
  actionType: 'backlog_revision_strategy' | 'progress_insights',
  state: StudyPlannerState,
  weekStartIso: string,
  accessToken?: string
): Promise<PlannerAiCallResult<AiRecommendationCard>> {
  const compactContext =
    actionType === 'backlog_revision_strategy'
      ? buildCompactBacklogRevisionContext(state)
      : buildCompactAnalyticsContext(state, weekStartIso);

  const res = await postAiPlannerAction(
    state.monthlyPlan.monthKey,
    actionType,
    compactContext,
    accessToken
  );

  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: res.errorCode,
      message: res.message ?? 'Unable to generate Gemini recommendation right now.',
    };
  }

  const payload = res.data as {
    title?: string;
    summary?: string;
    bullets?: string[];
  };

  if (
    typeof payload.summary !== 'string' ||
    !payload.summary.trim() ||
    !Array.isArray(payload.bullets) ||
    payload.bullets.length === 0
  ) {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: 'INVALID_AI_RESPONSE',
      message: 'Gemini returned an incomplete recommendation. Please retry.',
    };
  }

  return {
    ok: true,
    source: 'gemini',
    cached: res.cached,
    costInr: res.costInr,
    usage: res.usage,
    usageRecordSaved: res.usageRecordSaved,
    usageRecordWarning: res.usageRecordWarning,
    data: {
      id: `gem-rec-${Date.now().toString(36)}`,
      actionType,
      title:
        payload.title ??
        (actionType === 'backlog_revision_strategy'
          ? 'Gemini Backlog & Revision Strategy'
          : 'Gemini Progress Insights'),
      summary: payload.summary.trim(),
      bullets: payload.bullets.slice(0, 4),
      source: 'gemini',
      model: res.model,
      createdAt: Date.now(),
      monthKey: state.monthlyPlan.monthKey,
    },
  };
}

export async function requestGeminiSmartReplan(
  state: StudyPlannerState,
  weekStartIso: string,
  todayIso: string,
  accessToken?: string
): Promise<
  PlannerAiCallResult<{
    proposal: SmartReplanProposal;
    recommendation: AiRecommendationCard;
  }>
> {
  const res = await postAiPlannerAction(
    state.monthlyPlan.monthKey,
    'smart_replan',
    buildCompactReplanContext(state, weekStartIso, todayIso),
    accessToken
  );

  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: res.errorCode,
      message: res.message ?? 'Unable to reach Gemini for smart replan.',
    };
  }

  const payload = res.data as {
    summary?: string;
    reason?: string;
    bullets?: string[];
    reassignments?: Array<{ taskId?: string; dayOffset?: number }>;
  };

  if (typeof payload.summary !== 'string' || !payload.summary.trim()) {
    return {
      ok: false,
      source: 'unavailable',
      usage: res.usage,
      errorCode: 'INVALID_AI_RESPONSE',
      message: 'Gemini returned an incomplete Smart Replan proposal. Please retry.',
    };
  }

  const weekEndIso = addDaysIso(weekStartIso, 6);
  const dailyCapMins = Math.max(150, Math.round(state.setup.dailyHours * 60));
  const aiAssignMap = new Map<string, string>();
  const dayLoad: Record<string, number> = {};

  for (const t of state.tasks) {
    if (!t.completed && t.date >= todayIso && t.date <= weekEndIso) {
      dayLoad[t.date] = (dayLoad[t.date] ?? 0) + t.durationMinutes;
    }
  }

  for (const item of payload.reassignments ?? []) {
    if (!item || typeof item.taskId !== 'string') continue;
    const task = state.tasks.find((t) => t.id === item.taskId && !t.completed);
    if (!task) continue;
    const offset = Math.max(0, Math.min(7, Math.round(Number(item.dayOffset) || 0)));
    let targetDate = addDaysIso(weekStartIso, offset);
    if (targetDate < todayIso) {
      targetDate = todayIso;
    }
    if ((dayLoad[targetDate] ?? 0) + task.durationMinutes > dailyCapMins + 45) {
      // Spill to next Monday cleanly if AI target day is already near cap
      targetDate = addDaysIso(weekEndIso, 1);
    }
    dayLoad[targetDate] = (dayLoad[targetDate] ?? 0) + task.durationMinutes;
    if (targetDate !== task.date) {
      aiAssignMap.set(task.id, targetDate);
    }
  }

  // Also ensure any overdue incomplete tasks not explicitly mapped get shifted forward to >= todayIso
  let movedTasksCount = 0;
  let preservedPriorityCount = 0;

  const updatedTasks = state.tasks.map((t) => {
    const aiDate = aiAssignMap.get(t.id);
    if (aiDate) {
      movedTasksCount += 1;
      if (t.priority === 'high' || t.category === 'revision' || t.category === 'dpp') {
        preservedPriorityCount += 1;
      }
      return { ...t, date: aiDate };
    }
    if (!t.completed && t.date < todayIso && t.category !== 'break') {
      movedTasksCount += 1;
      if (t.priority === 'high' || t.category === 'revision' || t.category === 'dpp') {
        preservedPriorityCount += 1;
      }
      return { ...t, date: todayIso };
    }
    return t;
  });

  const weeklyMinutesAfter = updatedTasks
    .filter((t) => t.date >= weekStartIso && t.date <= weekEndIso)
    .reduce((sum, t) => sum + t.durationMinutes, 0);

  const proposal: SmartReplanProposal = {
    summary: payload.summary.trim(),
    reason:
      typeof payload.reason === 'string' && payload.reason.trim()
        ? payload.reason.trim()
        : 'Balanced remaining days within your daily study capacity.',
    source: 'gemini',
    movedTasksCount,
    preservedPriorityCount,
    updatedTasks,
    weeklyHoursAfter: Number((weeklyMinutesAfter / 60).toFixed(1)),
  };

  const recommendation: AiRecommendationCard = {
    id: `gem-replan-${Date.now().toString(36)}`,
    actionType: 'smart_replan',
    title: 'Gemini Smart Replan Strategy',
    summary: proposal.summary,
    bullets: Array.isArray(payload.bullets) ? payload.bullets.slice(0, 4) : [proposal.reason],
    source: 'gemini',
    model: res.model,
    createdAt: Date.now(),
    monthKey: state.monthlyPlan.monthKey,
  };

  return {
    ok: true,
    source: 'gemini',
    cached: res.cached,
    costInr: res.costInr,
    usage: res.usage,
    usageRecordSaved: res.usageRecordSaved,
    usageRecordWarning: res.usageRecordWarning,
    data: { proposal, recommendation },
  };
}
