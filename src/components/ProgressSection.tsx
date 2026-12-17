import { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Flame,
  HelpCircle,
  Plus,
  RefreshCw,
  Target,
  XCircle,
} from 'lucide-react';
import { NEET_CHAPTERS } from '../data/neetCurriculum';
import {
  fetchRealPracticeAnalytics,
  fetchRealSyllabusStats,
  fetchUserStudyMetrics,
  RealPracticeAnalytics,
  RealUserStudyMetrics,
} from '../services/realAnalyticsService';
import { RealSyllabusStats, StudentProfile } from '../types/appState';
import { ScreenHeader } from './ScreenHeader';

interface ProgressSectionProps {
  profile: StudentProfile;
  authUserId?: string;
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings: () => void;
  onLogMcqs: (count: number) => void;
  onOpenGoalsInSettings: () => void;
  onOpenChapter: (chapterId: string) => void;
}

const SUBJECTS = ['Physics', 'Chemistry', 'Biology'] as const;

export function ProgressSection({
  profile,
  authUserId,
  showBack = false,
  onBack,
  onOpenSettings,
  onLogMcqs,
  onOpenGoalsInSettings,
  onOpenChapter,
}: ProgressSectionProps) {
  const [metrics, setMetrics] = useState<RealUserStudyMetrics | null>(null);
  const [syllabusStats, setSyllabusStats] = useState<RealSyllabusStats | null>(null);
  const [practiceStats, setPracticeStats] = useState<RealPracticeAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);

  const loadRealData = async () => {
    if (!authUserId) return;
    setLoading(true);
    try {
      const [userMetrics, syllabus, practice] = await Promise.all([
        fetchUserStudyMetrics(authUserId),
        fetchRealSyllabusStats(authUserId),
        fetchRealPracticeAnalytics(authUserId),
      ]);
      setMetrics(userMetrics);
      setSyllabusStats(syllabus);
      setPracticeStats(practice);
      if (userMetrics.weeklyActivity.length > 0) {
        setSelectedDayIdx(userMetrics.weeklyActivity.length - 1);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRealData();
  }, [authUserId, profile.completedHoursToday, profile.completedMcqsToday]);

  // Use real metrics when loaded, or fallback cleanly to live profile values
  const effectiveHoursToday = metrics?.todayHours ?? profile.completedHoursToday;
  const effectiveMcqsToday = metrics?.todayMcqs ?? profile.completedMcqsToday;
  const effectiveStreak = metrics?.streakDays ?? profile.streakDays;
  const effectiveSessions = metrics?.todaySessions ?? profile.completedSessions;
  const weekHours = metrics?.weekHours ?? Number(effectiveHoursToday.toFixed(1));
  const monthHours = metrics?.monthHours ?? Number(effectiveHoursToday.toFixed(1));

  const hoursPct = Math.min(
    100,
    Math.round((effectiveHoursToday / Math.max(1, profile.dailyHoursGoal)) * 100)
  );
  const mcqPct = Math.min(
    100,
    Math.round((effectiveMcqsToday / Math.max(1, profile.dailyMcqGoal)) * 100)
  );
  const remainingHours = Math.max(0, Number((profile.dailyHoursGoal - effectiveHoursToday).toFixed(1)));

  // 7-day activity bars from real study sessions
  const weeklyBars =
    metrics && metrics.weeklyActivity.length === 7
      ? metrics.weeklyActivity
      : [
          { day: 'Mon', hours: 0, mcqs: 0 },
          { day: 'Tue', hours: 0, mcqs: 0 },
          { day: 'Wed', hours: 0, mcqs: 0 },
          { day: 'Thu', hours: 0, mcqs: 0 },
          { day: 'Fri', hours: 0, mcqs: 0 },
          { day: 'Sat', hours: 0, mcqs: 0 },
          { day: 'Sun', hours: effectiveHoursToday, mcqs: effectiveMcqsToday },
        ];

  const maxHours = Math.max(profile.dailyHoursGoal, ...weeklyBars.map((d) => d.hours), 1);
  const selectedDay = weeklyBars[selectedDayIdx] ?? weeklyBars[weeklyBars.length - 1];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="Progress & Analytics"
        subtitle={`${profile.targetYear} · Real Study Rhythm & NEET Readiness`}
        showBack={showBack}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        rightSlot={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadRealData()}
              aria-label="Refresh real analytics"
              disabled={loading}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onOpenGoalsInSettings}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Edit Goals
            </button>
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* KPI Grid */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Real Study Hours */}
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Study Hours Today</span>
                  <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
                    {remainingHours > 0 ? `${remainingHours}h remaining` : 'Target reached!'}
                  </span>
                </div>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {effectiveHoursToday.toFixed(1)}h{' '}
                  <span className="text-base font-medium text-slate-400">
                    / {profile.dailyHoursGoal}h
                  </span>
                </p>
                <div className="mt-4 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${hoursPct}%` }}
                    className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {hoursPct}% of daily study target
                </p>
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Week: {weekHours}h</span>
                <span>Month: {monthHours}h</span>
              </div>
            </div>

            {/* Real NEET MCQs Practiced */}
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>NEET MCQs Practiced</span>
                  {practiceStats && practiceStats.accuracyPercentage > 0 && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {practiceStats.accuracyPercentage}% accuracy
                    </span>
                  )}
                </div>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {effectiveMcqsToday}{' '}
                  <span className="text-base font-medium text-slate-400">
                    / {profile.dailyMcqGoal}
                  </span>
                </p>
                <div className="mt-4 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${mcqPct}%` }}
                    className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {mcqPct}% complete today
                  </span>
                  <button
                    type="button"
                    onClick={() => onLogMcqs(10)}
                    className="min-h-[30px] px-2.5 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-indigo-400 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>10 MCQs</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Total Answered: {practiceStats?.correctAnswers ? practiceStats.correctAnswers + practiceStats.incorrectAnswers : effectiveMcqsToday}</span>
                <span>Correct: {practiceStats?.correctAnswers ?? 0}</span>
              </div>
            </div>

            {/* Consistency Streak & Total Chapters */}
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>Consistency Streak</span>
                  <Flame className="w-4 h-4 text-amber-500" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {effectiveStreak} {effectiveStreak === 1 ? 'day' : 'days'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {effectiveStreak > 0
                    ? 'Keep studying daily to maintain your momentum!'
                    : 'Complete a focus session today to start your streak.'}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {syllabusStats?.completedChapters ?? profile.revisedChapterIds.length}/{syllabusStats?.totalChapters ?? NEET_CHAPTERS.length} chapters
                </span>
                <span>{effectiveSessions} sessions</span>
              </div>
            </div>
          </section>

          {/* 7-Day Study Activity Chart + Subject Breakdown */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* 7-Day Activity Rhythm */}
            <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                      Weekly Study Rhythm
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Real hours and questions logged across the past 7 days
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                      {selectedDay.day} · {selectedDay.hours.toFixed(1)}h
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedDay.mcqs} MCQs practiced
                    </p>
                  </div>
                </div>

                <div className="mt-7 grid grid-cols-7 gap-2 sm:gap-3 items-end h-44">
                  {weeklyBars.map((bar, idx) => {
                    const pct = bar.hours > 0 ? Math.max(14, Math.round((bar.hours / maxHours) * 100)) : 6;
                    const selected = selectedDayIdx === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedDayIdx(idx)}
                        className="h-full flex flex-col items-center justify-end gap-2 group cursor-pointer"
                      >
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200">
                          {bar.hours.toFixed(1)}
                        </span>
                        <div className="w-full flex-1 flex items-end">
                          <div
                            style={{ height: `${pct}%` }}
                            className={`w-full rounded-xl transition-all duration-200 ${
                              selected
                                ? 'breakloop-gradient-bg shadow-sm'
                                : bar.hours > 0
                                  ? 'bg-slate-300 dark:bg-slate-700 group-hover:bg-indigo-200 dark:group-hover:bg-indigo-900/70'
                                  : 'bg-slate-100 dark:bg-slate-800/60'
                            }`}
                          />
                        </div>
                        <span
                          className={`text-xs font-medium ${
                            selected
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {bar.day}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Past 7 days real activity</span>
                <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  Total: {weeklyBars.reduce((sum, b) => sum + b.hours, 0).toFixed(1)}h
                </span>
              </div>
            </div>

            {/* Real Subject Readiness Breakdown */}
            <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  Syllabus Readiness
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Calculated from verified completed chapters
                </p>

                <div className="mt-5 space-y-4">
                  {SUBJECTS.map((subj) => {
                    const chapters = NEET_CHAPTERS.filter((c) => c.subject === subj);
                    const subjectData = syllabusStats?.bySubject[subj];
                    const completedInSubject =
                      subjectData?.completed ??
                      chapters.filter((c) => profile.revisedChapterIds.includes(c.id)).length;
                    const totalInSubject = subjectData?.total ?? chapters.length;
                    const completionPct =
                      subjectData?.completionPct ??
                      (totalInSubject > 0 ? Math.round((completedInSubject / totalInSubject) * 100) : 0);

                    const nextChapter =
                      chapters.find((c) => !profile.revisedChapterIds.includes(c.id)) ??
                      chapters[0];

                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => onOpenChapter(nextChapter.id)}
                        className="w-full text-left group cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-xs font-medium mb-1.5">
                          <span className="text-slate-800 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors inline-flex items-center gap-1">
                            <span>{subj}</span>
                            <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                          </span>
                          <span className="tabular-nums text-slate-600 dark:text-slate-400">
                            {completedInSubject}/{totalInSubject} ({completionPct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${completionPct}%` }}
                            className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Priority: {profile.focusSubject}</span>
                <span className="tabular-nums">
                  Overall: {syllabusStats?.completionPct ?? 0}% completed
                </span>
              </p>
            </div>
          </section>

          {/* Real Practice & Accuracy Analytics Section */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  <Target className="w-4 h-4" />
                  <span>NEET Question Bank Analytics</span>
                </div>
                <h3 className="mt-1 font-display text-xl font-bold text-slate-950 dark:text-white">
                  Real MCQ Practice & Accuracy Performance
                </h3>
              </div>
              {practiceStats && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                  <Award className="w-4 h-4" />
                  <span>Overall Accuracy: {practiceStats.accuracyPercentage}%</span>
                </div>
              )}
            </div>

            {/* Practice KPI metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Available Questions</p>
                <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {practiceStats?.totalAvailable ?? 0}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">Published in Supabase</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Attempted Questions</p>
                <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                  {practiceStats?.totalAttempted ?? 0}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">Unique MCQs tried</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Correct Answers</span>
                </p>
                <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {practiceStats?.correctAnswers ?? 0}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">First-attempt correct</p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5 text-rose-500" />
                  <span>Incorrect Answers</span>
                </p>
                <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {practiceStats?.incorrectAnswers ?? 0}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">Target for active recall</p>
              </div>
            </div>

            {/* Subject-Wise Accuracy Details */}
            {practiceStats && Object.keys(practiceStats.bySubject).length > 0 ? (
              <div className="space-y-3 pt-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Accuracy by Subject
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {Object.entries(practiceStats.bySubject).map(([subj, data]) => (
                    <div
                      key={subj}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {subj}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {data.correct} / {data.total} correct
                        </p>
                      </div>
                      <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {data.accuracy}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                Practice chapter questions to see real subject-by-subject accuracy breakdowns here.
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
