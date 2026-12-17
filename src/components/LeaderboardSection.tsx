import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Crown,
  Medal,
  Search,
  ShieldCheck,
  ShieldOff,
  Trophy,
} from 'lucide-react';
import { GRAND_PRIZE_CONFIG } from '../data/leaderboardData';
import { fetchRealLeaderboardStandings } from '../services/realAnalyticsService';
import { StudentProfile } from '../types/appState';
import { AnonIdentity } from '../types/community';
import { FlashcardProgressMap } from '../types/flashcards';
import {
  CompetitionProgressState,
  LeaderboardPeriod,
  LeaderboardStudentRecord,
  RewardClaimRecord,
} from '../types/leaderboard';
import {
  calculateCombinedRewardMonths,
  calculatePeriodXpTotals,
  calculateStudentXpBreakdown,
  evaluatePeriodEligibility,
} from '../utils/leaderboardEligibility';
import { AnonAvatar } from './AnonAvatar';
import { ScreenHeader } from './ScreenHeader';

interface LeaderboardSectionProps {
  profile: StudentProfile;
  identity: AnonIdentity;
  flashcardProgress: FlashcardProgressMap;
  competitionProgress: CompetitionProgressState;
  rewardClaims: RewardClaimRecord[];
  authUserId?: string;
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings: () => void;
  onOpenRules: () => void;
}

type EligibilityFilter = 'all' | 'eligible' | 'winners';
type SubjectFilter = 'All' | 'Physics' | 'Chemistry' | 'Biology';

function getCountdownLabel(period: LeaderboardPeriod, nowMs: number): string {
  const now = new Date(nowMs);
  let target: Date;

  if (period === 'weekly') {
    // Next Monday 00:00 local
    const day = now.getDay(); // 0=Sun..6=Sat
    const daysUntilMonday = day === 0 ? 1 : 8 - day;
    target = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + daysUntilMonday,
      0,
      0,
      0
    );
  } else if (period === 'monthly') {
    target = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0);
  } else {
    target = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
  }

  const diff = Math.max(0, target.getTime() - nowMs);
  const days = Math.floor(diff / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diff % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  return `${days}d ${hours}h ${mins}m left`;
}

function getPeriodXp(student: LeaderboardStudentRecord, period: LeaderboardPeriod): number {
  if (period === 'weekly') return student.weeklyXp;
  if (period === 'monthly') return student.monthlyXp;
  return student.yearlyXp;
}

export function LeaderboardSection({
  profile,
  identity,
  flashcardProgress,
  competitionProgress,
  rewardClaims,
  showBack = false,
  onBack,
  onOpenSettings,
  authUserId,
  onOpenRules,
}: LeaderboardSectionProps) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [searchQuery, setSearchQuery] = useState('');
  const [eligibilityFilter, setEligibilityFilter] = useState<EligibilityFilter>('all');
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>('All');
  const [showXpDetails, setShowXpDetails] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [remoteStudents, setRemoteStudents] = useState<LeaderboardStudentRecord[]>([]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    fetchRealLeaderboardStandings(period, authUserId).then((list) => {
      if (active) {
        setRemoteStudents(list);
      }
    });
    return () => {
      active = false;
    };
  }, [period, authUserId]);

  const xpBreakdown = useMemo(
    () => calculateStudentXpBreakdown(profile, flashcardProgress),
    [profile, flashcardProgress]
  );

  const currentRewardSummary = useMemo(
    () =>
      calculateCombinedRewardMonths(
        competitionProgress.weeklyWins,
        competitionProgress.monthlyWins,
        competitionProgress.totalRewardMonths
      ),
    [competitionProgress]
  );

  const currentStudentRecord: LeaderboardStudentRecord = useMemo(() => {
    const knownCards = Object.values(flashcardProgress).filter((s) => s === 'known').length;
    const { weeklyXp, monthlyXp, yearlyXp } = calculatePeriodXpTotals(
      xpBreakdown,
      competitionProgress
    );

    return {
      id: authUserId || 'current-student',
      anonHandle: identity.handle,
      avatarPalette: identity.paletteIndex,
      avatarPattern: identity.patternIndex,
      isCurrentUser: true,
      weeklyXp,
      monthlyXp,
      yearlyXp,
      weeklyWins: competitionProgress.weeklyWins,
      monthlyWins: competitionProgress.monthlyWins,
      yearlyWins: competitionProgress.yearlyWins,
      totalRewardMonths: currentRewardSummary.totalRewardMonths,
      studyHours: Number(profile.completedHoursToday.toFixed(1)),
      flashcardsMastered: knownCards,
      mcqsSolved: profile.completedMcqsToday,
      streakDays: profile.streakDays,
      achievementsCount: Math.floor(xpBreakdown.achievementsXp / 60),
      focusSubject:
        profile.focusSubject === 'Strategy' ? 'Physics' : profile.focusSubject,
    };
  }, [
    authUserId,
    identity,
    profile,
    flashcardProgress,
    xpBreakdown,
    competitionProgress,
    currentRewardSummary.totalRewardMonths,
  ]);

  // Real sorted ranking for the selected period from genuine student records
  const rankedAll = useMemo(() => {
    // Exclude the current student from remote list to avoid duplicate
    const peers = remoteStudents.filter(
      (s) => s.id !== (authUserId || 'current-student') && !s.isCurrentUser
    );
    const combined = [currentStudentRecord, ...peers];

    return combined
      .sort((a, b) => getPeriodXp(b, period) - getPeriodXp(a, period))
      .map((student, idx) => ({
        student,
        rank: idx + 1,
        xp: getPeriodXp(student, period),
        eligibility: evaluatePeriodEligibility(student, period),
      }));
  }, [currentStudentRecord, remoteStudents, period, authUserId]);

  const currentUserEntry =
    rankedAll.find((entry) => entry.student.isCurrentUser) ?? rankedAll[0];

  const topEligibleEntry = rankedAll.find((entry) => entry.eligibility.eligible);

  const podiumTopThree = rankedAll.slice(0, 3);
  // Display order on podium: #2 Left, #1 Center, #3 Right
  const podiumDisplayOrder =
    podiumTopThree.length === 3
      ? [podiumTopThree[1], podiumTopThree[0], podiumTopThree[2]]
      : podiumTopThree;

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rankedAll
      .filter((entry) => {
        if (eligibilityFilter === 'eligible') return entry.eligibility.eligible;
        if (eligibilityFilter === 'winners') {
          return (
            entry.student.weeklyWins > 0 ||
            entry.student.monthlyWins > 0 ||
            entry.student.yearlyWins > 0
          );
        }
        return true;
      })
      .filter(
        (entry) =>
          subjectFilter === 'All' || entry.student.focusSubject === subjectFilter
      )
      .filter((entry) => !q || entry.student.anonHandle.toLowerCase().includes(q));
  }, [rankedAll, eligibilityFilter, subjectFilter, searchQuery]);

  const countdownText = getCountdownLabel(period, nowMs);
  const availableRewardsCount = rewardClaims.filter((c) => c.status === 'Available').length;

  const periodHeadline =
    period === 'weekly'
      ? '2 Weekly Wins = 1 month free subscription (11-month combined max)'
      : period === 'monthly'
        ? '1 Monthly Win = 1 month free subscription (11-month combined max)'
        : `${GRAND_PRIZE_CONFIG.title} · Open to all students`;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="Leaderboard & Rewards"
        subtitle="Anonymous NEET rankings & prizes"
        showBack={showBack}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        rightSlot={
          <button
            type="button"
            onClick={onOpenRules}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>
              Rules{availableRewardsCount > 0 ? ` (${availableRewardsCount})` : ''}
            </span>
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Period Tabs + Live Reset Countdown */}
          <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Leaderboard competition period"
              className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 self-start"
            >
              {(
                [
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'yearly', label: 'Yearly' },
                ] as const
              ).map((tab) => {
                const active = period === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPeriod(tab.id)}
                    className={`min-h-[40px] px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'breakloop-gradient-bg text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-1.5 font-medium text-indigo-600 dark:text-indigo-400 tabular-nums">
                <Clock className="w-4 h-4" />
                <span>{countdownText}</span>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="text-slate-600 dark:text-slate-300">{periodHeadline}</span>
            </div>
          </section>

          {/* Yearly Grand Prize Feature Card */}
          {period === 'yearly' && (
            <section className="rounded-3xl breakloop-gradient-bg text-white p-6 sm:p-7 shadow-[0_18px_40px_-14px_rgba(79,70,229,0.45)] flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-medium text-white/85">
                  <Award className="w-4 h-4" />
                  <span>{GRAND_PRIZE_CONFIG.seasonLabel}</span>
                </div>
                <h2 className="mt-2 font-display text-xl sm:text-2xl font-bold">
                  {GRAND_PRIZE_CONFIG.title}
                </h2>
                <p className="mt-1 text-sm text-white/90">
                  {GRAND_PRIZE_CONFIG.subtitle}
                </p>
                <p className="mt-2.5 text-xs text-white/80">
                  Independent eligibility: Students who reach the 11-month weekly/monthly limit can still compete in the Yearly Leaderboard, and XP earned across weekly and monthly rounds accumulates here all year.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenRules}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-white text-slate-950 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
              >
                Prize Details &amp; Rules
              </button>
            </section>
          )}

          {/* Current Student Highlighted Position + XP Breakdown */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-indigo-300/80 dark:border-indigo-700/70 p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <AnonAvatar
                  paletteIndex={currentUserEntry.student.avatarPalette}
                  patternIndex={currentUserEntry.student.avatarPattern}
                  size={48}
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white">
                      {currentUserEntry.student.anonHandle} (You)
                    </span>
                    <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      Rank #{currentUserEntry.rank}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {currentUserEntry.xp.toLocaleString()} XP ·{' '}
                    {currentUserEntry.student.weeklyWins}W /{' '}
                    {currentUserEntry.student.monthlyWins}M (
                    {currentRewardSummary.totalRewardMonths}/11 mo free) ·{' '}
                    {currentUserEntry.student.yearlyWins}Y wins ·{' '}
                    {currentUserEntry.student.streakDays}-day streak
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    currentUserEntry.eligibility.eligible
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {currentUserEntry.eligibility.eligible ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                  ) : (
                    <ShieldOff className="w-4 h-4 shrink-0" />
                  )}
                  <span>{currentUserEntry.eligibility.label}</span>
                </span>

                <button
                  type="button"
                  onClick={() => setShowXpDetails((prev) => !prev)}
                  aria-expanded={showXpDetails}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-indigo-300 transition-colors cursor-pointer"
                >
                  <span>XP Sources</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showXpDetails ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
            </div>

            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {currentUserEntry.eligibility.detail}
            </p>

            {showXpDetails && (
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] p-3">
                  <p className="text-slate-500 dark:text-slate-400">Study Sessions</p>
                  <p className="mt-1 font-mono font-bold text-slate-950 dark:text-white tabular-nums">
                    +{xpBreakdown.studySessionsXp} XP
                  </p>
                  {xpBreakdown.dailySessionCapReached && (
                    <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                      Daily cap reached
                    </p>
                  )}
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] p-3">
                  <p className="text-slate-500 dark:text-slate-400">Flashcards</p>
                  <p className="mt-1 font-mono font-bold text-slate-950 dark:text-white tabular-nums">
                    +{xpBreakdown.flashcardsXp} XP
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] p-3">
                  <p className="text-slate-500 dark:text-slate-400">Practice MCQs</p>
                  <p className="mt-1 font-mono font-bold text-slate-950 dark:text-white tabular-nums">
                    +{xpBreakdown.mcqsXp} XP
                  </p>
                  {xpBreakdown.dailyMcqCapReached && (
                    <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                      Daily cap reached
                    </p>
                  )}
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] p-3">
                  <p className="text-slate-500 dark:text-slate-400">Consistency</p>
                  <p className="mt-1 font-mono font-bold text-slate-950 dark:text-white tabular-nums">
                    +{xpBreakdown.streakXp} XP
                  </p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] p-3 col-span-2 sm:col-span-1">
                  <p className="text-slate-500 dark:text-slate-400">Achievements</p>
                  <p className="mt-1 font-mono font-bold text-slate-950 dark:text-white tabular-nums">
                    +{xpBreakdown.achievementsXp} XP
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Top 3 Premium Podium */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                Top 3 Podium
              </h2>
              {topEligibleEntry && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Leading reward contender:{' '}
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    {topEligibleEntry.student.anonHandle} (#{topEligibleEntry.rank})
                  </span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              {podiumDisplayOrder.map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const medalStyles = isFirst
                  ? 'border-amber-300 dark:border-amber-500/60 shadow-[0_18px_36px_-18px_rgba(217,119,6,0.35)] sm:pb-8'
                  : isSecond
                    ? 'border-slate-300 dark:border-slate-600'
                    : 'border-orange-300/80 dark:border-orange-700/60';

                const rankAccent = isFirst
                  ? 'text-amber-600 dark:text-amber-400'
                  : isSecond
                    ? 'text-slate-500 dark:text-slate-300'
                    : 'text-orange-700 dark:text-orange-400';

                return (
                  <div
                    key={entry.student.id}
                    className={`rounded-3xl bg-white dark:bg-[#111726] border p-5 text-center transition-all ${medalStyles} ${
                      isFirst ? 'order-first sm:order-none' : ''
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1.5 text-xs font-bold">
                      {isFirst ? (
                        <Crown className={`w-4 h-4 ${rankAccent}`} />
                      ) : (
                        <Medal className={`w-4 h-4 ${rankAccent}`} />
                      )}
                      <span className={`font-mono tabular-nums ${rankAccent}`}>
                        #{entry.rank} {isFirst ? 'Gold' : isSecond ? 'Silver' : 'Bronze'}
                      </span>
                    </div>

                    <div className="mt-3.5 flex justify-center">
                      <AnonAvatar
                        paletteIndex={entry.student.avatarPalette}
                        patternIndex={entry.student.avatarPattern}
                        size={isFirst ? 60 : 50}
                      />
                    </div>

                    <p className="mt-3 font-display text-base font-bold text-slate-950 dark:text-white truncate">
                      {entry.student.anonHandle}
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {entry.xp.toLocaleString()} XP
                    </p>

                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {entry.student.focusSubject} · {entry.student.weeklyWins}W /{' '}
                      {entry.student.monthlyWins}M ·{' '}
                      {
                        calculateCombinedRewardMonths(
                          entry.student.weeklyWins,
                          entry.student.monthlyWins,
                          entry.student.totalRewardMonths
                        ).totalRewardMonths
                      }
                      /11 mo
                    </p>

                    <p
                      className={`mt-2.5 text-[11px] font-medium inline-flex items-center justify-center gap-1 ${
                        entry.eligibility.eligible
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {entry.eligibility.eligible ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ShieldOff className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {entry.eligibility.eligible ? 'Reward eligible' : 'Reward cap reached'}
                      </span>
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Search & Filters */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                {(
                  [
                    { id: 'all', label: 'All Ranks' },
                    { id: 'eligible', label: 'Eligible Only' },
                    { id: 'winners', label: 'Past Winners' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setEligibilityFilter(item.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      eligibilityFilter === item.id
                        ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto">
                {(['All', 'Physics', 'Chemistry', 'Biology'] as const).map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSubjectFilter(subj)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      subjectFilter === subj
                        ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search anonymous handle..."
                aria-label="Search leaderboard students"
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-2xl bg-white dark:bg-[#111726] border border-slate-200/90 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
              />
            </div>
          </section>

          {/* Full Standings List */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Standings ({filteredList.length})</span>
              <span>XP &amp; Eligibility</span>
            </div>

            {filteredList.length === 0 ? (
              <div className="p-8 text-center">
                <Trophy className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="mt-2 font-display text-base font-bold text-slate-950 dark:text-white">
                  No matching participants
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setEligibilityFilter('all');
                    setSubjectFilter('All');
                  }}
                  className="mt-4 min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredList.map(({ student, rank, xp, eligibility }) => (
                  <div
                    key={student.id}
                    className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      student.isCurrentUser
                        ? 'bg-indigo-50/60 dark:bg-indigo-950/25'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-7 font-mono text-sm font-bold tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        #{rank}
                      </span>
                      <AnonAvatar
                        paletteIndex={student.avatarPalette}
                        patternIndex={student.avatarPattern}
                        size={38}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                          {student.anonHandle} {student.isCurrentUser ? '(You)' : ''}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {student.focusSubject} · {student.studyHours}h · {student.mcqsSolved} MCQs ·{' '}
                          {student.weeklyWins}W / {student.monthlyWins}M (
                          {
                            calculateCombinedRewardMonths(
                              student.weeklyWins,
                              student.monthlyWins,
                              student.totalRewardMonths
                            ).totalRewardMonths
                          }
                          /11 mo)
                        </p>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 pl-10 sm:pl-0 shrink-0">
                      <span className="font-mono text-sm font-bold text-slate-950 dark:text-white tabular-nums">
                        {xp.toLocaleString()} XP
                      </span>
                      <span
                        className={`text-[11px] font-medium inline-flex items-center gap-1 ${
                          eligibility.eligible
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {eligibility.eligible ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : (
                          <ShieldOff className="w-3 h-3" />
                        )}
                        <span>{eligibility.label}</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
