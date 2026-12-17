import { StudentProfile } from '../types/appState';
import { FlashcardProgressMap } from '../types/flashcards';
import {
  CombinedRewardSummary,
  CompetitionProgressState,
  LeaderboardPeriod,
  LeaderboardStudentRecord,
  PeriodEligibilityResult,
  RewardClaimRecord,
  StudentSubscriptionState,
  SubscriptionRefundSummary,
  XpBreakdown,
} from '../types/leaderboard';

export const WEEKLY_WINS_PER_REWARD_MONTH = 2;
export const MONTHLY_WINS_PER_REWARD_MONTH = 1;
export const MAX_COMBINED_REWARD_MONTHS = 11;
export const SUBSCRIPTION_ANNUAL_CAP_MONTHS = 12;

export const DAILY_SESSION_XP_CAP = 6; // max 6 sessions/day counted
export const DAILY_MCQ_XP_CAP = 120; // max 120 MCQs/day counted

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Calculates combined free subscription reward months from weekly and monthly wins.
 * - 2 weekly wins = 1 month free subscription
 * - 1 monthly win = 1 month free subscription
 * - Combined maximum = 11 months free subscription (never exceeded)
 */
export function calculateCombinedRewardMonths(
  weeklyWins: number,
  monthlyWins: number,
  recordedTotalMonths?: number
): CombinedRewardSummary {
  const safeWeekly = Math.max(0, Math.floor(weeklyWins));
  const safeMonthly = Math.max(0, Math.floor(monthlyWins));
  const weeklyRewardMonths = Math.floor(safeWeekly / WEEKLY_WINS_PER_REWARD_MONTH);
  const monthlyRewardMonths = safeMonthly * MONTHLY_WINS_PER_REWARD_MONTH;
  const rawCombinedMonths = weeklyRewardMonths + monthlyRewardMonths;
  const computedTotal = Math.min(MAX_COMBINED_REWARD_MONTHS, rawCombinedMonths);
  const totalRewardMonths =
    typeof recordedTotalMonths === 'number'
      ? Math.min(MAX_COMBINED_REWARD_MONTHS, Math.max(computedTotal, recordedTotalMonths))
      : computedTotal;
  const remainingRewardMonths = Math.max(0, MAX_COMBINED_REWARD_MONTHS - totalRewardMonths);

  return {
    weeklyWins: safeWeekly,
    monthlyWins: safeMonthly,
    weeklyRewardMonths,
    monthlyRewardMonths,
    rawCombinedMonths,
    totalRewardMonths,
    remainingRewardMonths,
    reachedMaxLimit: totalRewardMonths >= MAX_COMBINED_REWARD_MONTHS,
  };
}

/**
 * Evaluates reward eligibility independently for Weekly, Monthly, and Yearly competitions.
 * - Weekly & Monthly share the combined 11-month maximum reward limit.
 * - Yearly Leaderboard participation is ALWAYS open, even after reaching 11 months.
 */
export function evaluatePeriodEligibility(
  student: Pick<
    LeaderboardStudentRecord,
    'weeklyWins' | 'monthlyWins' | 'yearlyWins' | 'totalRewardMonths'
  >,
  period: LeaderboardPeriod
): PeriodEligibilityResult {
  if (period === 'yearly') {
    return {
      eligible: true,
      reasonCode: 'eligible',
      label: 'Eligible for Grand Prize',
      detail:
        'Yearly leaderboard participation is independent. Students at the 11-month limit can still compete here.',
    };
  }

  const summary = calculateCombinedRewardMonths(
    student.weeklyWins,
    student.monthlyWins,
    student.totalRewardMonths
  );

  if (summary.reachedMaxLimit) {
    return {
      eligible: false,
      reasonCode: 'combined-limit-reached',
      label: '11-month limit reached',
      detail:
        'Reached the maximum 11 months of free subscription from weekly and monthly wins combined. Future weekly/monthly prize rounds are locked; Yearly remains open.',
    };
  }

  if (period === 'weekly') {
    const progressTowardNext = summary.weeklyWins % WEEKLY_WINS_PER_REWARD_MONTH;
    return {
      eligible: true,
      reasonCode: 'eligible',
      label: `Eligible (${summary.totalRewardMonths}/${MAX_COMBINED_REWARD_MONTHS} mo)`,
      detail: `2 weekly wins = 1 month free (${progressTowardNext}/2 toward next month). ${summary.remainingRewardMonths} of ${MAX_COMBINED_REWARD_MONTHS} reward months remaining.`,
    };
  }

  return {
    eligible: true,
    reasonCode: 'eligible',
    label: `Eligible (${summary.totalRewardMonths}/${MAX_COMBINED_REWARD_MONTHS} mo)`,
    detail: `Each monthly win adds 1 month free subscription. ${summary.remainingRewardMonths} of ${MAX_COMBINED_REWARD_MONTHS} reward months remaining.`,
  };
}

/**
 * Applies a newly earned competition win while:
 * 1) Never exceeding 11 total reward months (partial award if close to 11)
 * 2) Preventing duplicate reward awards via rewardKey
 * 3) Increasing yearly XP simultaneously with weekly/monthly XP without resetting yearly XP
 */
export function applyCompetitionWinReward(
  state: CompetitionProgressState,
  input: {
    period: LeaderboardPeriod;
    rewardKey: string;
    xpEarned: number;
  }
): {
  nextState: CompetitionProgressState;
  monthsAwarded: number;
  blockedByCap: boolean;
  duplicateBlocked: boolean;
} {
  const safeXp = Math.max(0, Math.round(input.xpEarned));

  // Yearly XP always accumulates from competition activity and never resets on wins
  const updatedWeeklyXp =
    state.weeklyCompetitionXp + (input.period === 'weekly' ? safeXp : 0);
  const updatedMonthlyXp =
    state.monthlyCompetitionXp + (input.period === 'monthly' ? safeXp : 0);
  const updatedYearlyBaseXp =
    state.yearlyBaseXp + (input.period === 'yearly' ? safeXp : 0);

  if (state.awardedRewardKeys.includes(input.rewardKey)) {
    return {
      nextState: {
        ...state,
        weeklyCompetitionXp: updatedWeeklyXp,
        monthlyCompetitionXp: updatedMonthlyXp,
        yearlyBaseXp: updatedYearlyBaseXp,
      },
      monthsAwarded: 0,
      blockedByCap: false,
      duplicateBlocked: true,
    };
  }

  if (input.period === 'yearly') {
    return {
      nextState: {
        ...state,
        yearlyWins: state.yearlyWins + 1,
        weeklyCompetitionXp: updatedWeeklyXp,
        monthlyCompetitionXp: updatedMonthlyXp,
        yearlyBaseXp: updatedYearlyBaseXp,
        awardedRewardKeys: [...state.awardedRewardKeys, input.rewardKey],
      },
      monthsAwarded: 0,
      blockedByCap: false,
      duplicateBlocked: false,
    };
  }

  const currentSummary = calculateCombinedRewardMonths(
    state.weeklyWins,
    state.monthlyWins,
    state.totalRewardMonths
  );

  if (currentSummary.reachedMaxLimit) {
    return {
      nextState: {
        ...state,
        weeklyCompetitionXp: updatedWeeklyXp,
        monthlyCompetitionXp: updatedMonthlyXp,
        yearlyBaseXp: updatedYearlyBaseXp,
      },
      monthsAwarded: 0,
      blockedByCap: true,
      duplicateBlocked: false,
    };
  }

  const nextWeeklyWins =
    input.period === 'weekly' ? state.weeklyWins + 1 : state.weeklyWins;
  const nextMonthlyWins =
    input.period === 'monthly' ? state.monthlyWins + 1 : state.monthlyWins;

  const earnedMonthIncrement =
    input.period === 'monthly'
      ? 1
      : nextWeeklyWins % WEEKLY_WINS_PER_REWARD_MONTH === 0
        ? 1
        : 0;

  // Award only the remaining months needed to reach 11; never exceed 11
  const monthsAwarded = Math.min(earnedMonthIncrement, currentSummary.remainingRewardMonths);
  const nextTotalRewardMonths = Math.min(
    MAX_COMBINED_REWARD_MONTHS,
    currentSummary.totalRewardMonths + monthsAwarded
  );

  return {
    nextState: {
      weeklyWins: nextWeeklyWins,
      monthlyWins: nextMonthlyWins,
      yearlyWins: state.yearlyWins,
      totalRewardMonths: nextTotalRewardMonths,
      weeklyCompetitionXp: updatedWeeklyXp,
      monthlyCompetitionXp: updatedMonthlyXp,
      yearlyBaseXp: updatedYearlyBaseXp,
      awardedRewardKeys: [...state.awardedRewardKeys, input.rewardKey],
    },
    monthsAwarded,
    blockedByCap: false,
    duplicateBlocked: false,
  };
}

/**
 * Computes genuine competition XP from verified learning activity with anti-farming daily caps.
 */
export function calculateStudentXpBreakdown(
  profile: StudentProfile,
  flashcardProgress: FlashcardProgressMap
): XpBreakdown {
  const countedSessions = Math.min(profile.completedSessions, DAILY_SESSION_XP_CAP);
  const studySessionsXp = countedSessions * 40;

  // Unique cards marked known or revision (prevents toggling same card repeatedly to farm XP)
  const uniqueReviewedCards = Object.values(flashcardProgress).filter(
    (status) => status === 'known' || status === 'revision'
  ).length;
  const knownCards = Object.values(flashcardProgress).filter(
    (status) => status === 'known'
  ).length;
  const flashcardsXp = knownCards * 20 + Math.max(0, uniqueReviewedCards - knownCards) * 10;

  const countedMcqs = Math.min(profile.completedMcqsToday, DAILY_MCQ_XP_CAP);
  const mcqsXp = countedMcqs * 2;

  const streakXp = Math.min(profile.streakDays, 30) * 25;

  let achievements = 0;
  if (profile.revisedChapterIds.length >= 1) achievements += 1;
  if (knownCards >= 5) achievements += 1;
  if (profile.streakDays >= 5) achievements += 1;
  if (profile.completedSessions >= 4) achievements += 1;
  const achievementsXp = achievements * 60;

  return {
    studySessionsXp,
    flashcardsXp,
    mcqsXp,
    streakXp,
    achievementsXp,
    totalBonusXp: studySessionsXp + flashcardsXp + mcqsXp + streakXp + achievementsXp,
    dailySessionCapReached: profile.completedSessions >= DAILY_SESSION_XP_CAP,
    dailyMcqCapReached: profile.completedMcqsToday >= DAILY_MCQ_XP_CAP,
  };
}

/**
 * Computes period XP totals so XP earned from weekly and monthly competitions
 * increases yearly XP simultaneously and never resets on wins.
 */
export function calculatePeriodXpTotals(
  xpBreakdown: XpBreakdown,
  competition: Pick<
    CompetitionProgressState,
    'weeklyCompetitionXp' | 'monthlyCompetitionXp' | 'yearlyBaseXp'
  >
) {
  const weeklyXp = xpBreakdown.totalBonusXp + competition.weeklyCompetitionXp;
  const monthlyXp = Math.round(xpBreakdown.totalBonusXp * 1.5) + competition.monthlyCompetitionXp;
  const yearlyXp =
    competition.yearlyBaseXp +
    xpBreakdown.totalBonusXp +
    competition.weeklyCompetitionXp +
    competition.monthlyCompetitionXp;

  return { weeklyXp, monthlyXp, yearlyXp };
}

/**
 * Calculates active subscription stacking (free months added AFTER current subscription ends)
 * and automatic refund eligibility when active paid + free rewards reach 12+ months at once.
 * Prevents duplicate refunds via refundedPaidMonths & processedRefundKeys.
 */
export function calculateSubscriptionAndRefundSummary(
  subscription: StudentSubscriptionState,
  freeRewardMonthsInput: number,
  nowMs: number = Date.now()
): SubscriptionRefundSummary {
  const freeRewardMonths = Math.min(
    MAX_COMBINED_REWARD_MONTHS,
    Math.max(0, Math.floor(freeRewardMonthsInput))
  );
  const activePaidMonths = subscription.hasActiveSubscription
    ? Math.max(0, Math.floor(subscription.paidMonthsRemaining))
    : 0;
  const totalDurationMonths = activePaidMonths + freeRewardMonths;

  const freeMonthsStartAt =
    subscription.hasActiveSubscription && subscription.currentPeriodEndsAt > nowMs
      ? subscription.currentPeriodEndsAt
      : nowMs;
  const freeMonthsEndAt = freeMonthsStartAt + freeRewardMonths * MONTH_MS;

  const reachedTwelveMonthsAtOnce =
    subscription.hasActiveSubscription &&
    activePaidMonths > 0 &&
    freeRewardMonths > 0 &&
    totalDurationMonths >= SUBSCRIPTION_ANNUAL_CAP_MONTHS;

  const extraPaidMonthsTotal = reachedTwelveMonthsAtOnce
    ? Math.min(
        activePaidMonths,
        Math.max(0, totalDurationMonths - SUBSCRIPTION_ANNUAL_CAP_MONTHS)
      )
    : 0;

  const alreadyRefundedMonths = Math.min(
    extraPaidMonthsTotal,
    Math.max(0, subscription.refundedPaidMonths)
  );
  const pendingRefundMonths = Math.max(0, extraPaidMonthsTotal - alreadyRefundedMonths);
  const pendingRefundAmountInr = pendingRefundMonths * subscription.monthlyPlanPriceInr;

  let refundStatus: SubscriptionRefundSummary['refundStatus'] = 'Not applicable';
  if (subscription.hasActiveSubscription) {
    if (totalDurationMonths < SUBSCRIPTION_ANNUAL_CAP_MONTHS) {
      refundStatus = 'No overlap yet';
    } else if (extraPaidMonthsTotal === 0) {
      refundStatus = 'No overlap yet';
    } else if (pendingRefundMonths === 0) {
      refundStatus = 'Refund processed';
    } else if (nowMs < subscription.currentPeriodEndsAt) {
      refundStatus = 'Scheduled after current subscription ends';
    } else {
      refundStatus = 'Eligible for refund payout';
    }
  }

  return {
    hasActiveSubscription: subscription.hasActiveSubscription,
    activePaidMonths,
    freeRewardMonths,
    totalDurationMonths,
    freeMonthsStartAt,
    freeMonthsEndAt,
    reachedTwelveMonthsAtOnce,
    extraPaidMonthsTotal,
    alreadyRefundedMonths,
    pendingRefundMonths,
    pendingRefundAmountInr,
    refundStatus,
  };
}

export function hasDuplicateRewardClaim(
  claims: RewardClaimRecord[],
  rewardKey: string
): boolean {
  return claims.some((c) => c.rewardKey === rewardKey && c.status === 'Claimed');
}

export function hasDuplicateRefundKey(
  subscription: StudentSubscriptionState,
  refundKey: string
): boolean {
  return subscription.processedRefundKeys.includes(refundKey);
}
