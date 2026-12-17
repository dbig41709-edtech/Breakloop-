import { ArrowRight, Atom, ChevronRight, Dna, Flame, FlaskConical, MessageSquare, Plus } from 'lucide-react';
import { NEET_CHAPTERS } from '../data/neetCurriculum';
import { StudentProfile } from '../types/appState';
import { CommunityPost } from '../types/community';
import { AnonAvatar } from './AnonAvatar';
import { BreakLoopMark } from './BreakLoopLogo';
import { ScreenHeader } from './ScreenHeader';

interface HomeDashboardProps {
  profile: StudentProfile;
  recentPosts: CommunityPost[];
  onStartStudy: () => void;
  onOpenChapter: (chapterId: string) => void;
  onOpenCommunity: () => void;
  onOpenThread: (postId: string) => void;
  onOpenProgress: () => void;
  onOpenSettings: () => void;
  onQuickLogMcqs: (count: number) => void;
  onOpenWelcome: () => void;
}

const SUBJECT_META = [
  {
    subject: 'Physics' as const,
    icon: Atom,
    tagline: 'Derivations & numericals',
    chapterId: 'phy-electrostatics',
  },
  {
    subject: 'Chemistry' as const,
    icon: FlaskConical,
    tagline: 'Mechanisms & NCERT trends',
    chapterId: 'chem-organic',
  },
  {
    subject: 'Biology' as const,
    icon: Dna,
    tagline: 'Line-by-line NCERT recall',
    chapterId: 'bio-genetics',
  },
];

export function HomeDashboard({
  profile,
  recentPosts,
  onStartStudy,
  onOpenChapter,
  onOpenCommunity,
  onOpenThread,
  onOpenProgress,
  onOpenSettings,
  onQuickLogMcqs,
  onOpenWelcome,
}: HomeDashboardProps) {
  const firstName = profile.name.trim().split(/\s+/)[0] || 'Student';
  const hoursPct = Math.min(
    100,
    Math.round((profile.completedHoursToday / Math.max(1, profile.dailyHoursGoal)) * 100)
  );
  const mcqPct = Math.min(
    100,
    Math.round((profile.completedMcqsToday / Math.max(1, profile.dailyMcqGoal)) * 100)
  );

  const recommendedChapter =
    NEET_CHAPTERS.find(
      (c) => c.subject === profile.focusSubject && !profile.revisedChapterIds.includes(c.id)
    ) ??
    NEET_CHAPTERS.find((c) => c.subject === profile.focusSubject) ??
    NEET_CHAPTERS[0];

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        showWordmark
        onOpenSettings={onOpenSettings}
        rightSlot={
          <button
            type="button"
            onClick={onOpenWelcome}
            className="hidden sm:inline-flex min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            About BreakLoop
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-7 pb-24 lg:pb-10">
          {/* Student Greeting & Unboxed Status Strip */}
          <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                {profile.targetYear} · Priority: {profile.focusSubject}
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-[-0.025em] text-slate-950 dark:text-white text-balance">
                Ready to study, {firstName}.
              </h1>
            </div>

            <div className="flex items-center gap-4 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                <Flame className="w-4 h-4" />
                <span>{profile.streakDays}-day streak</span>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span>{profile.completedSessions} sessions</span>
            </div>
          </section>

          {/* Hero Active Focus Card */}
          <section className="rounded-3xl breakloop-gradient-bg text-white p-6 sm:p-8 shadow-[0_18px_40px_-14px_rgba(79,70,229,0.45)] relative overflow-hidden">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="max-w-xl">
                <div className="flex items-center gap-2.5 text-xs font-medium text-white/85">
                  <BreakLoopMark size={18} variant="mono-light" animatedBreak />
                  <span>Break the study loop · Active Recall</span>
                </div>
                <h2 className="mt-3 font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-balance">
                  Up next: {recommendedChapter.title}
                </h2>
                <p className="mt-1.5 text-sm text-white/85">
                  {recommendedChapter.subject} · {recommendedChapter.ncertUnit} ·{' '}
                  {recommendedChapter.estimatedMinutes} min revision
                </p>

                <div className="mt-5 max-w-sm">
                  <div className="flex items-center justify-between text-xs text-white/90 tabular-nums mb-1.5">
                    <span>Today&apos;s study progress</span>
                    <span>
                      {profile.completedHoursToday.toFixed(1)}h / {profile.dailyHoursGoal}h ({hoursPct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white/20 overflow-hidden">
                    <div
                      style={{ width: `${hoursPct}%` }}
                      className="h-full rounded-full bg-white transition-all duration-300"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenChapter(recommendedChapter.id)}
                  className="min-h-[48px] px-6 py-3 rounded-2xl bg-white text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-slate-50 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                >
                  <span>Start Chapter Recall</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onStartStudy}
                  className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-white/15 text-white font-medium text-xs sm:text-sm inline-flex items-center justify-center hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Focus Timer
                </button>
              </div>
            </div>
          </section>

          {/* NEET Subject Tracks */}
          <section>
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white">
                NEET Subject Tracks
              </h2>
              <button
                type="button"
                onClick={onStartStudy}
                className="text-xs sm:text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                All chapters
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {SUBJECT_META.map((item) => {
                const Icon = item.icon;
                const chapters = NEET_CHAPTERS.filter((c) => c.subject === item.subject);
                const completedInSubject = chapters.filter((c) =>
                  profile.revisedChapterIds.includes(c.id)
                ).length;
                const avgMastery =
                  chapters.length > 0
                    ? Math.round((completedInSubject / chapters.length) * 100)
                    : 0;

                return (
                  <button
                    key={item.subject}
                    type="button"
                    onClick={() => onOpenChapter(item.chapterId)}
                    className="group text-left rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer flex flex-col justify-between"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="h-10 w-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 inline-flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                    </div>

                    <div className="mt-4">
                      <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                        {item.subject}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {item.tagline}
                      </p>
                    </div>

                    <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">
                        {completedInSubject}/{chapters.length} modules
                      </span>
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        {avgMastery}% ready
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Two-Column Split: Daily Targets & Anonymous NEET Discussions */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Daily Practice Snapshot */}
            <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                    Daily MCQ Target
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenProgress}
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Analytics
                  </button>
                </div>

                <p className="mt-4 font-display text-3xl font-extrabold tabular-nums text-slate-950 dark:text-white">
                  {profile.completedMcqsToday}{' '}
                  <span className="text-base font-medium text-slate-400">
                    / {profile.dailyMcqGoal} MCQs
                  </span>
                </p>

                <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${mcqPct}%` }}
                    className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {mcqPct}% of today&apos;s question goal completed
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onQuickLogMcqs(10)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:border-indigo-400 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log +10 MCQs</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenProgress}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  View Progress
                </button>
              </div>
            </div>

            {/* Recent Anonymous NEET Discussions */}
            <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                    Anonymous NEET Discussions
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenCommunity}
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Open Community
                  </button>
                </div>

                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
                  {recentPosts.slice(0, 2).map((post) => (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => onOpenThread(post.id)}
                      className="w-full py-3.5 first:pt-1 last:pb-1 text-left group flex items-start justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <AnonAvatar
                          paletteIndex={post.authorPalette}
                          patternIndex={post.authorPattern}
                          size={34}
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-indigo-600 dark:text-indigo-400">
                              {post.subject}
                            </span>{' '}
                            · {post.topic} · {post.authorHandle}
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2">
                            {post.title}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400 tabular-nums shrink-0 mt-1">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{post.replies.length}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Identity protected · Random alias active
                </span>
                <button
                  type="button"
                  onClick={onOpenCommunity}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Ask a Doubt
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
