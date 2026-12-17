export type LeaderboardPeriod = 'weekly' | 'monthly' | 'yearly';

export type EligibilityBadgeState = 'eligible' | 'combined-limit-reached';

export interface GrandPrizeConfig {
  id: string;
  seasonLabel: string;
  title: string;
  subtitle: string;
  rewardValue: string;
  highlights: string[];
}

export interface LeaderboardStudentRecord {
  id: string;
  anonHandle: string;
  avatarPalette: number;
  avatarPattern: number;
  isCurrentUser?: boolean;
  weeklyXp: number;
  monthlyXp: number;
  yearlyXp: number;
  weeklyWins: number;
  monthlyWins: number;
  yearlyWins: number;
  totalRewardMonths?: number;
  studyHours: number;
  flashcardsMastered: number;
  mcqsSolved: number;
  streakDays: number;
  achievementsCount: number;
  focusSubject: 'Physics' | 'Chemistry' | 'Biology';
}

export interface RewardClaimRecord {
  id: string;
  rewardKey: string;
  period: LeaderboardPeriod;
  title: string;
  rewardMonths: number;
  earnedAt: number;
  status: 'Claimed' | 'Available';
}

export interface PeriodEligibilityResult {
  eligible: boolean;
  reasonCode: EligibilityBadgeState;
  label: string;
  detail: string;
}

export interface XpBreakdown {
  studySessionsXp: number;
  flashcardsXp: number;
  mcqsXp: number;
  streakXp: number;
  achievementsXp: number;
  totalBonusXp: number;
  dailySessionCapReached: boolean;
  dailyMcqCapReached: boolean;
}

export interface CombinedRewardSummary {
  weeklyWins: number;
  monthlyWins: number;
  weeklyRewardMonths: number;
  monthlyRewardMonths: number;
  rawCombinedMonths: number;
  totalRewardMonths: number;
  remainingRewardMonths: number;
  reachedMaxLimit: boolean;
}

export interface CompetitionProgressState {
  weeklyWins: number;
  monthlyWins: number;
  yearlyWins: number;
  totalRewardMonths: number;
  weeklyCompetitionXp: number;
  monthlyCompetitionXp: number;
  yearlyBaseXp: number;
  awardedRewardKeys: string[];
}

export interface StudentSubscriptionState {
  hasActiveSubscription: boolean;
  paidMonthsRemaining: number;
  monthlyPlanPriceInr: number;
  currentPeriodEndsAt: number;
  refundedPaidMonths: number;
  processedRefundKeys: string[];
}

export interface SubscriptionRefundSummary {
  hasActiveSubscription: boolean;
  activePaidMonths: number;
  freeRewardMonths: number;
  totalDurationMonths: number;
  freeMonthsStartAt: number;
  freeMonthsEndAt: number;
  reachedTwelveMonthsAtOnce: boolean;
  extraPaidMonthsTotal: number;
  alreadyRefundedMonths: number;
  pendingRefundMonths: number;
  pendingRefundAmountInr: number;
  refundStatus:
    | 'Not applicable'
    | 'No overlap yet'
    | 'Scheduled after current subscription ends'
    | 'Eligible for refund payout'
    | 'Refund processed';
}
