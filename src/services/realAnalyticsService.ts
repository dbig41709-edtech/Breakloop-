import { formatSupabaseError, isMissingSchemaError } from '../lib/supabaseClient';
import { supabase } from '../supabaseClient.js';
import { NEET_SYLLABUS_CATALOG } from '../data/neetPlannerSyllabus';
import type {
  ChapterProgressRecord,
  ChapterStatus,
  DailyStudyPoint,
  RealActivityDay,
  RealSyllabusStats,
  StudySessionRecord,
} from '../types/appState';
import type { NeetSubject } from '../types/community';
import type {
  LeaderboardPeriod,
  LeaderboardStudentRecord,
} from '../types/leaderboard';
import { evaluatePeriodEligibility } from '../utils/leaderboardEligibility';
import type { CrudResult } from './supabaseSync';

/**
 * Normalizes date to YYYY-MM-DD in local timezone.
 */
export function getLocalDateString(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ============================================================================
// 1. REAL STUDY SESSIONS TRACKER
// ============================================================================

export async function recordStudySession(
  userId: string,
  session: {
    sessionId?: string;
    subject: NeetSubject;
    chapterId?: string;
    chapterTitle?: string;
    durationMinutes: number;
    startedAt: string;
    endedAt: string;
    sessionType?: 'focus' | 'chapter_recall' | 'quick_log' | 'revision';
    notes?: string;
  }
): Promise<CrudResult<StudySessionRecord>> {
  try {
    const sId = session.sessionId || `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const duration = Math.max(0, Number(session.durationMinutes.toFixed(2)));

    const payload = {
      user_id: userId,
      session_id: sId,
      subject: session.subject,
      chapter_id: session.chapterId || null,
      chapter_title: session.chapterTitle || null,
      duration_minutes: duration,
      started_at: session.startedAt,
      ended_at: session.endedAt,
      session_type: session.sessionType || 'focus',
      notes: session.notes || null,
    };

    const { data, error } = await supabase
      .from('study_sessions')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (isMissingSchemaError(error)) {
        return {
          ok: false,
          schemaPending: true,
          error: 'study_sessions table is pending. Run supabase/migrations/20261215_breakloop_real_study_and_leaderboard.sql in Supabase SQL Editor.',
        };
      }
      return { ok: false, error: formatSupabaseError(error, 'Failed to record study session.') };
    }

    const record: StudySessionRecord = {
      id: String(data.id),
      userId: String(data.user_id),
      sessionId: String(data.session_id),
      subject: data.subject as NeetSubject,
      chapterId: data.chapter_id ? String(data.chapter_id) : undefined,
      chapterTitle: data.chapter_title ? String(data.chapter_title) : undefined,
      durationMinutes: Number(data.duration_minutes),
      startedAt: String(data.started_at),
      endedAt: String(data.ended_at),
      sessionType: data.session_type,
      notes: data.notes ? String(data.notes) : undefined,
      createdAt: String(data.created_at),
    };

    // Update student_profiles daily hours and sessions in Supabase
    void refreshProfileStudyStats(userId);

    return { ok: true, data: record };
  } catch (err) {
    return { ok: false, error: formatSupabaseError(err, 'Network error recording study session.') };
  }
}

export async function fetchStudySessions(
  userId: string,
  limit = 50
): Promise<CrudResult<StudySessionRecord[]>> {
  try {
    const { data, error } = await supabase
      .from('study_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('started_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (isMissingSchemaError(error)) {
        return { ok: true, data: [], schemaPending: true };
      }
      return { ok: false, error: formatSupabaseError(error, 'Failed to load study sessions.') };
    }

    const items: StudySessionRecord[] = (data ?? []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      sessionId: String(row.session_id),
      subject: row.subject as NeetSubject,
      chapterId: row.chapter_id ? String(row.chapter_id) : undefined,
      chapterTitle: row.chapter_title ? String(row.chapter_title) : undefined,
      durationMinutes: Number(row.duration_minutes),
      startedAt: String(row.started_at),
      endedAt: String(row.ended_at),
      sessionType: row.session_type,
      notes: row.notes ? String(row.notes) : undefined,
      createdAt: String(row.created_at),
    }));

    return { ok: true, data: items };
  } catch (err) {
    return { ok: false, error: formatSupabaseError(err, 'Network error loading study sessions.') };
  }
}

// ============================================================================
// 2. REAL DAILY, WEEKLY, MONTHLY METRICS & STREAK CALCULATION
// ============================================================================

export interface RealUserStudyMetrics {
  todayHours: number;
  todaySessions: number;
  todayMcqs: number;
  weekHours: number;
  monthHours: number;
  streakDays: number;
  longestStreakDays: number;
  weeklyActivity: DailyStudyPoint[];
  dailyActivityMap: Record<string, RealActivityDay>;
}

export async function fetchUserStudyMetrics(userId: string): Promise<RealUserStudyMetrics> {
  const now = new Date();
  const todayStr = getLocalDateString(now);

  // Start of today, start of this week (Monday), start of this month
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const dayOfWeek = (now.getDay() + 6) % 7; // 0=Mon..6=Sun
  const startOfWeek = new Date(startOfToday.getTime() - dayOfWeek * 86400000);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);

  // Prepare rolling 7 days for the weekly chart
  const weekDayDates: Date[] = [];
  for (let i = 6; i >= 0; i--) {
    weekDayDates.push(new Date(startOfToday.getTime() - i * 86400000));
  }

  try {
    const [sessionsRes, attemptsRes, tasksRes] = await Promise.all([
      supabase
        .from('study_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('started_at', { ascending: false }),
      supabase
        .from('neet_quiz_attempts')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      supabase
        .from('weekly_tasks')
        .select('*')
        .eq('user_id', userId)
        .eq('completed', true),
    ]);

    const sessions = sessionsRes.data ?? [];
    const attempts = attemptsRes.data ?? [];
    const tasks = tasksRes.data ?? [];

    let todayHours = 0;
    let todaySessions = 0;
    let weekHours = 0;
    let monthHours = 0;

    // Daily breakdown maps
    const dayHoursMap: Record<string, number> = {};
    const daySessionsMap: Record<string, number> = {};
    const dayMcqsMap: Record<string, number> = {};
    const dayTasksMap: Record<string, number> = {};

    sessions.forEach((s) => {
      const sDate = new Date(s.started_at);
      const dStr = getLocalDateString(sDate);
      const hrs = Number(s.duration_minutes ?? 0) / 60;

      dayHoursMap[dStr] = (dayHoursMap[dStr] || 0) + hrs;
      daySessionsMap[dStr] = (daySessionsMap[dStr] || 0) + 1;

      if (sDate >= startOfToday) {
        todayHours += hrs;
        todaySessions += 1;
      }
      if (sDate >= startOfWeek) {
        weekHours += hrs;
      }
      if (sDate >= startOfMonth) {
        monthHours += hrs;
      }
    });

    let todayMcqs = 0;
    attempts.forEach((a) => {
      const aDate = new Date(a.created_at);
      const dStr = getLocalDateString(aDate);
      const count = Number(a.total_questions ?? 0);

      dayMcqsMap[dStr] = (dayMcqsMap[dStr] || 0) + count;
      if (aDate >= startOfToday) {
        todayMcqs += count;
      }
    });

    tasks.forEach((t) => {
      if (t.task_date) {
        dayTasksMap[t.task_date] = (dayTasksMap[t.task_date] || 0) + 1;
      }
    });

    // Compute genuine consecutive streak from actual activity days
    // A qualifying day has at least 1 study session, OR >= 5 MCQs, OR >= 1 completed task
    const activeDates = new Set<string>();
    Object.keys(dayHoursMap).forEach((d) => {
      if (dayHoursMap[d] > 0.05) activeDates.add(d);
    });
    Object.keys(dayMcqsMap).forEach((d) => {
      if (dayMcqsMap[d] >= 5) activeDates.add(d);
    });
    Object.keys(dayTasksMap).forEach((d) => {
      if (dayTasksMap[d] >= 1) activeDates.add(d);
    });

    // Check consecutive days backward from today
    let streakDays = 0;
    const checkDate = new Date(startOfToday);
    const todayActive = activeDates.has(todayStr);

    if (todayActive) {
      streakDays = 1;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      // Check if yesterday was active; if so, streak is alive from yesterday
      checkDate.setDate(checkDate.getDate() - 1);
      const yesterdayStr = getLocalDateString(checkDate);
      if (activeDates.has(yesterdayStr)) {
        streakDays = 1;
        checkDate.setDate(checkDate.getDate() - 1);
      }
    }

    if (streakDays > 0) {
      while (true) {
        const dStr = getLocalDateString(checkDate);
        if (activeDates.has(dStr)) {
          streakDays++;
          checkDate.setDate(checkDate.getDate() - 1);
        } else {
          break;
        }
      }
    }

    // Longest streak calculation
    const sortedDates = Array.from(activeDates).sort();
    let longestStreakDays = 0;
    let currentRun = 0;
    let prevMs = 0;

    sortedDates.forEach((d) => {
      const ms = new Date(d).getTime();
      if (prevMs === 0) {
        currentRun = 1;
      } else {
        const diffDays = Math.round((ms - prevMs) / 86400000);
        if (diffDays === 1) {
          currentRun++;
        } else if (diffDays > 1) {
          currentRun = 1;
        }
      }
      prevMs = ms;
      if (currentRun > longestStreakDays) {
        longestStreakDays = currentRun;
      }
    });

    // Build the 7-day weekly activity rhythm using real data
    const weeklyActivity: DailyStudyPoint[] = weekDayDates.map((d) => {
      const dStr = getLocalDateString(d);
      const dayName = DAY_LABELS[d.getDay()];
      return {
        day: dayName,
        hours: Number((dayHoursMap[dStr] || 0).toFixed(1)),
        mcqs: dayMcqsMap[dStr] || 0,
      };
    });

    const dailyActivityMap: Record<string, RealActivityDay> = {};
    weekDayDates.forEach((d) => {
      const dStr = getLocalDateString(d);
      dailyActivityMap[dStr] = {
        date: dStr,
        dayLabel: DAY_LABELS[d.getDay()],
        hours: Number((dayHoursMap[dStr] || 0).toFixed(1)),
        mcqs: dayMcqsMap[dStr] || 0,
        tasksCompleted: dayTasksMap[dStr] || 0,
        sessionsCount: daySessionsMap[dStr] || 0,
      };
    });

    return {
      todayHours: Number(todayHours.toFixed(1)),
      todaySessions,
      todayMcqs,
      weekHours: Number(weekHours.toFixed(1)),
      monthHours: Number(monthHours.toFixed(1)),
      streakDays,
      longestStreakDays: Math.max(longestStreakDays, streakDays),
      weeklyActivity,
      dailyActivityMap,
    };
  } catch {
    // If offline or tables pending, return clean zero metrics
    const weeklyActivity: DailyStudyPoint[] = weekDayDates.map((d) => ({
      day: DAY_LABELS[d.getDay()],
      hours: 0,
      mcqs: 0,
    }));
    return {
      todayHours: 0,
      todaySessions: 0,
      todayMcqs: 0,
      weekHours: 0,
      monthHours: 0,
      streakDays: 0,
      longestStreakDays: 0,
      weeklyActivity,
      dailyActivityMap: {},
    };
  }
}

export async function refreshProfileStudyStats(userId: string): Promise<void> {
  try {
    const metrics = await fetchUserStudyMetrics(userId);
    await supabase.from('student_profiles').update({
      completed_hours_today: metrics.todayHours,
      completed_sessions: metrics.todaySessions,
      completed_mcqs_today: metrics.todayMcqs,
      streak_days: metrics.streakDays,
    }).eq('user_id', userId);
  } catch {
    // Non-fatal background sync
  }
}

// ============================================================================
// 3. REAL NEET SYLLABUS & CHAPTER PREPARATION TRACKER
// ============================================================================

export async function fetchRealSyllabusStats(
  userId?: string
): Promise<RealSyllabusStats> {
  const subjects: Array<Exclude<NeetSubject, 'Strategy'>> = ['Physics', 'Chemistry', 'Biology'];
  const baseStats: RealSyllabusStats = {
    totalChapters: NEET_SYLLABUS_CATALOG.length,
    completedChapters: 0,
    inProgressChapters: 0,
    notStartedChapters: NEET_SYLLABUS_CATALOG.length,
    completionPct: 0,
    bySubject: {
      Physics: { total: 0, completed: 0, inProgress: 0, notStarted: 0, revised: 0, completionPct: 0, masteryPct: 0 },
      Chemistry: { total: 0, completed: 0, inProgress: 0, notStarted: 0, revised: 0, completionPct: 0, masteryPct: 0 },
      Biology: { total: 0, completed: 0, inProgress: 0, notStarted: 0, revised: 0, completionPct: 0, masteryPct: 0 },
    },
  };

  subjects.forEach((s) => {
    const total = NEET_SYLLABUS_CATALOG.filter((c) => c.subject === s).length;
    baseStats.bySubject[s].total = total;
    baseStats.bySubject[s].notStarted = total;
  });

  if (!userId) return baseStats;

  try {
    const [progRes, profileRes] = await Promise.all([
      supabase.from('chapter_progress').select('*').eq('user_id', userId),
      supabase.from('student_profiles').select('revised_chapter_ids').eq('user_id', userId).maybeSingle(),
    ]);

    const records = progRes.data ?? [];
    const revisedIds = new Set<string>(
      Array.isArray(profileRes.data?.revised_chapter_ids) ? profileRes.data.revised_chapter_ids : []
    );

    const progressMap = new Map<string, ChapterProgressRecord>();
    records.forEach((r) => {
      progressMap.set(r.chapter_id, {
        id: String(r.id),
        userId: String(r.user_id),
        chapterId: String(r.chapter_id),
        subject: r.subject as Exclude<NeetSubject, 'Strategy'>,
        status: r.status as ChapterStatus,
        revisionCount: Number(r.revision_count ?? 0),
        lastRevisedAt: r.last_revised_at ? String(r.last_revised_at) : undefined,
      });
    });

    let completedTotal = 0;
    let inProgressTotal = 0;

    subjects.forEach((s) => {
      const subjectChapters = NEET_SYLLABUS_CATALOG.filter((c) => c.subject === s);
      let sCompleted = 0;
      let sInProgress = 0;
      let sRevised = 0;

      subjectChapters.forEach((ch) => {
        const p = progressMap.get(ch.id);
        const isRevised = revisedIds.has(ch.id) || (p?.revisionCount ?? 0) > 0;
        if (isRevised) sRevised++;

        if (p?.status === 'completed' || isRevised) {
          sCompleted++;
        } else if (p?.status === 'in_progress') {
          sInProgress++;
        }
      });

      const sTotal = subjectChapters.length;
      const sNotStarted = Math.max(0, sTotal - (sCompleted + sInProgress));
      const sPct = sTotal > 0 ? Math.round((sCompleted / sTotal) * 100) : 0;
      const sMastery = sTotal > 0 ? Math.round(((sCompleted + sRevised * 0.5) / Math.max(1, sTotal * 1.5)) * 100) : 0;

      baseStats.bySubject[s] = {
        total: sTotal,
        completed: sCompleted,
        inProgress: sInProgress,
        notStarted: sNotStarted,
        revised: sRevised,
        completionPct: Math.min(100, sPct),
        masteryPct: Math.min(100, sMastery),
      };

      completedTotal += sCompleted;
      inProgressTotal += sInProgress;
    });

    baseStats.completedChapters = completedTotal;
    baseStats.inProgressChapters = inProgressTotal;
    baseStats.notStartedChapters = Math.max(0, baseStats.totalChapters - (completedTotal + inProgressTotal));
    baseStats.completionPct =
      baseStats.totalChapters > 0
        ? Math.round((completedTotal / baseStats.totalChapters) * 100)
        : 0;

    return baseStats;
  } catch {
    return baseStats;
  }
}

export async function setChapterPreparationStatus(
  userId: string,
  chapterId: string,
  subject: Exclude<NeetSubject, 'Strategy'>,
  status: ChapterStatus,
  incrementRevision = false
): Promise<CrudResult> {
  try {
    const { data: existing } = await supabase
      .from('chapter_progress')
      .select('revision_count')
      .eq('user_id', userId)
      .eq('chapter_id', chapterId)
      .maybeSingle();

    const currentCount = Number(existing?.revision_count ?? 0);
    const newCount = incrementRevision ? currentCount + 1 : currentCount;

    const { error } = await supabase.from('chapter_progress').upsert({
      user_id: userId,
      chapter_id: chapterId,
      subject,
      status,
      revision_count: newCount,
      last_revised_at: incrementRevision ? new Date().toISOString() : undefined,
    }, { onConflict: 'user_id,chapter_id' });

    if (error && !isMissingSchemaError(error)) {
      return { ok: false, error: formatSupabaseError(error, 'Failed to update chapter progress.') };
    }

    // Also update revised_chapter_ids in student_profiles
    if (status === 'completed' || incrementRevision) {
      const { data: p } = await supabase
        .from('student_profiles')
        .select('revised_chapter_ids')
        .eq('user_id', userId)
        .maybeSingle();

      const ids = Array.isArray(p?.revised_chapter_ids) ? (p.revised_chapter_ids as string[]) : [];
      if (!ids.includes(chapterId)) {
        await supabase
          .from('student_profiles')
          .update({ revised_chapter_ids: [...ids, chapterId] })
          .eq('user_id', userId);
      }
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatSupabaseError(err, 'Network error updating chapter status.') };
  }
}

// ============================================================================
// 4. REAL QUESTION BANK & PRACTICE ANALYTICS
// ============================================================================

export interface RealPracticeAnalytics {
  totalAvailable: number;
  totalAttempted: number;
  correctAnswers: number;
  incorrectAnswers: number;
  unattempted: number;
  accuracyPercentage: number;
  bySubject: Record<string, { total: number; correct: number; accuracy: number }>;
  byChapter: Record<string, { total: number; correct: number; accuracy: number }>;
  recentQuizCount: number;
}

export async function fetchRealPracticeAnalytics(
  userId?: string
): Promise<RealPracticeAnalytics> {
  const result: RealPracticeAnalytics = {
    totalAvailable: 0,
    totalAttempted: 0,
    correctAnswers: 0,
    incorrectAnswers: 0,
    unattempted: 0,
    accuracyPercentage: 0,
    bySubject: {},
    byChapter: {},
    recentQuizCount: 0,
  };

  try {
    // 1. Total available published questions
    const { count, error: qErr } = await supabase
      .from('neet_questions')
      .select('*', { count: 'exact', head: true })
      .eq('is_published', true);

    result.totalAvailable = Number(count ?? 0);

    if (!userId) {
      result.unattempted = result.totalAvailable;
      return result;
    }

    // 2. User's quiz attempts
    const { data: attempts, error: aErr } = await supabase
      .from('neet_quiz_attempts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (aErr || !attempts) {
      result.unattempted = result.totalAvailable;
      return result;
    }

    result.recentQuizCount = attempts.length;

    let correctTotal = 0;
    let incorrectTotal = 0;
    const uniqueAttemptedQIds = new Set<string>();

    attempts.forEach((att) => {
      const snap = Array.isArray(att.answers_snapshot) ? att.answers_snapshot : [];
      const subj = att.subject || 'General NEET';
      const chap = att.chapter || 'All Chapters';

      if (!result.bySubject[subj]) {
        result.bySubject[subj] = { total: 0, correct: 0, accuracy: 0 };
      }
      if (!result.byChapter[chap]) {
        result.byChapter[chap] = { total: 0, correct: 0, accuracy: 0 };
      }

      snap.forEach((ans: { questionId?: string; correct?: boolean }) => {
        if (ans.questionId) uniqueAttemptedQIds.add(ans.questionId);
        if (ans.correct) {
          correctTotal++;
          result.bySubject[subj].correct++;
          result.byChapter[chap].correct++;
        } else {
          incorrectTotal++;
        }
        result.bySubject[subj].total++;
        result.byChapter[chap].total++;
      });
    });

    const totalAttemptedAnswers = correctTotal + incorrectTotal;
    result.totalAttempted = uniqueAttemptedQIds.size;
    result.correctAnswers = correctTotal;
    result.incorrectAnswers = incorrectTotal;
    result.unattempted = Math.max(0, result.totalAvailable - uniqueAttemptedQIds.size);
    result.accuracyPercentage =
      totalAttemptedAnswers > 0
        ? Number(((correctTotal / totalAttemptedAnswers) * 100).toFixed(1))
        : 0;

    // Calculate subject & chapter accuracy percentages
    Object.keys(result.bySubject).forEach((s) => {
      const item = result.bySubject[s];
      item.accuracy = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
    });

    Object.keys(result.byChapter).forEach((c) => {
      const item = result.byChapter[c];
      item.accuracy = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
    });

    return result;
  } catch {
    return result;
  }
}

// ============================================================================
// 5. REAL LEADERBOARD STANDINGS (NO FICTIONAL STUDENTS)
// ============================================================================

export async function fetchRealLeaderboardStandings(
  period: LeaderboardPeriod,
  currentUserId?: string
): Promise<LeaderboardStudentRecord[]> {
  try {
    let profiles: Array<Record<string, unknown>> | null = null;
    const { data: rpcProfiles, error: rpcError } = await supabase.rpc(
      'get_leaderboard_standings'
    );

    if (!rpcError && Array.isArray(rpcProfiles)) {
      profiles = rpcProfiles as Array<Record<string, unknown>>;
    } else if (currentUserId) {
      // Fallback before SQL migration is applied: query ONLY the current user's own row
      const { data: ownProfile, error: ownError } = await supabase
        .from('student_profiles')
        .select(
          'user_id, nickname, avatar_palette, avatar_pattern, focus_subject, streak_days, completed_sessions, completed_hours_today, completed_mcqs_today, revised_chapter_ids'
        )
        .eq('user_id', currentUserId);
      if (!ownError && Array.isArray(ownProfile)) {
        profiles = ownProfile as Array<Record<string, unknown>>;
      }
    }

    if (!profiles || profiles.length === 0) {
      return [];
    }

    const records: LeaderboardStudentRecord[] = profiles.map((p) => {
      const isCurrent = p.user_id === currentUserId;
      const hours = Number(p.completed_hours_today ?? 0);
      const sessions = Number(p.completed_sessions ?? 0);
      const mcqs = Number(p.completed_mcqs_today ?? 0);
      const streak = Number(p.streak_days ?? 0);
      const revisedCount = Array.isArray(p.revised_chapter_ids) ? p.revised_chapter_ids.length : 0;

      // Genuine XP calculation without arbitrary fake baseline offsets
      const sessionXp = Math.min(sessions, 6) * 40;
      const mcqXp = Math.min(mcqs, 120) * 2;
      const streakXp = Math.min(streak, 30) * 25;
      const achievementsXp = revisedCount * 60;
      const baseRealXp = sessionXp + mcqXp + streakXp + achievementsXp;

      const weeklyXp = baseRealXp;
      const monthlyXp = Math.round(baseRealXp * 1.5);
      const yearlyXp = Math.round(baseRealXp * 2.5);

      return {
        id: String(p.user_id),
        anonHandle:
          typeof p.nickname === 'string' && p.nickname.trim().length > 0
            ? p.nickname
            : `Student_${String(p.user_id).slice(0, 5)}`,
        avatarPalette: Number(p.avatar_palette ?? 1),
        avatarPattern: Number(p.avatar_pattern ?? 0),
        isCurrentUser: isCurrent,
        weeklyXp,
        monthlyXp,
        yearlyXp,
        weeklyWins: 0,
        monthlyWins: 0,
        yearlyWins: 0,
        totalRewardMonths: 0,
        studyHours: hours,
        flashcardsMastered: revisedCount * 4,
        mcqsSolved: mcqs,
        streakDays: streak,
        achievementsCount: revisedCount,
        focusSubject: (p.focus_subject as 'Physics' | 'Chemistry' | 'Biology') || 'Physics',
      };
    });

    // Sort by period XP descending
    records.sort((a, b) => {
      const xpA = period === 'weekly' ? a.weeklyXp : period === 'monthly' ? a.monthlyXp : a.yearlyXp;
      const xpB = period === 'weekly' ? b.weeklyXp : period === 'monthly' ? b.monthlyXp : b.yearlyXp;
      return xpB - xpA;
    });

    return records;
  } catch {
    return [];
  }
}
