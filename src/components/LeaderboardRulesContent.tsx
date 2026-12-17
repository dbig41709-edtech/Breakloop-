import { useState } from 'react';
import {
  Award,
  CalendarClock,
  Check,
  CreditCard,
  Gift,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { GRAND_PRIZE_CONFIG } from '../data/leaderboardData';
import {
  CompetitionProgressState,
  GrandPrizeConfig,
  RewardClaimRecord,
  StudentSubscriptionState,
} from '../types/leaderboard';
import {
  calculateCombinedRewardMonths,
  calculateSubscriptionAndRefundSummary,
  DAILY_MCQ_XP_CAP,
  DAILY_SESSION_XP_CAP,
  MAX_COMBINED_REWARD_MONTHS,
  MONTHLY_WINS_PER_REWARD_MONTH,
  SUBSCRIPTION_ANNUAL_CAP_MONTHS,
  WEEKLY_WINS_PER_REWARD_MONTH,
} from '../utils/leaderboardEligibility';

interface LeaderboardRulesContentProps {
  competitionProgress: CompetitionProgressState;
  subscriptionState: StudentSubscriptionState;
  claims: RewardClaimRecord[];
  onClaimReward: (rewardKey: string) => boolean;
  onUpdateSubscriptionPlan?: (paidMonthsRemaining: number) => void;
  onProcessRefund?: (refundKey: string, refundMonths: number) => boolean;
}

export function LeaderboardRulesContent({
  competitionProgress,
  subscriptionState,
  claims,
  onClaimReward,
  onUpdateSubscriptionPlan,
  onProcessRefund,
}: LeaderboardRulesContentProps) {
  const [prizeConfig] = useState<GrandPrizeConfig>(GRAND_PRIZE_CONFIG);
  const [claimFeedback, setClaimFeedback] = useState<string | null>(null);
  const [refundFeedback, setRefundFeedback] = useState<string | null>(null);

  const rewardSummary = calculateCombinedRewardMonths(
    competitionProgress.weeklyWins,
    competitionProgress.monthlyWins,
    competitionProgress.totalRewardMonths
  );

  const subscriptionSummary = calculateSubscriptionAndRefundSummary(
    subscriptionState,
    rewardSummary.totalRewardMonths
  );

  const yearlyTotalXp =
    competitionProgress.yearlyBaseXp +
    competitionProgress.weeklyCompetitionXp +
    competitionProgress.monthlyCompetitionXp;

  const handleClaim = (rewardKey: string) => {
    const ok = onClaimReward(rewardKey);
    setClaimFeedback(
      ok
        ? 'Reward claimed! Duplicate claims for this reward are permanently locked.'
        : 'This reward has already been claimed.'
    );
    window.setTimeout(() => setClaimFeedback(null), 3000);
  };

  const handleRefundAction = () => {
    if (!onProcessRefund || subscriptionSummary.pendingRefundMonths <= 0) return;
    const refundKey = `refund-${subscriptionSummary.activePaidMonths}p-${subscriptionSummary.freeRewardMonths}r`;
    const ok = onProcessRefund(refundKey, subscriptionSummary.pendingRefundMonths);
    setRefundFeedback(
      ok
        ? 'Refund scheduled cleanly after your current paid subscription ends. Duplicate refunds are blocked.'
        : 'Refund for this overlap has already been recorded.'
    );
    window.setTimeout(() => setRefundFeedback(null), 3500);
  };

  return (
    <div className="space-y-6">
      {/* Simple-Language Official Rules */}
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
        <div className="flex items-center gap-2.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
          <Trophy className="w-4 h-4" />
          <span>Leaderboard Rules &amp; Rewards</span>
        </div>
        <h2 className="mt-2 font-display text-xl font-bold text-slate-950 dark:text-white">
          How Rewards Work
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          Simple, transparent competition rules with automatic reward tracking and duplicate protection.
        </p>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-5">
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {WEEKLY_WINS_PER_REWARD_MONTH} Weekly Winner
            </p>
            <p className="mt-1.5 font-display text-base font-bold text-slate-950 dark:text-white">
              1 Month Free Subscription
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Winning 2 weekly leaderboards adds 1 month to your total free BreakLoop subscription rewards.
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-5">
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              Monthly Winner
            </p>
            <p className="mt-1.5 font-display text-base font-bold text-slate-950 dark:text-white">
              {MONTHLY_WINS_PER_REWARD_MONTH} Month Free Subscription
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Winning a monthly leaderboard adds 1 month to your total free BreakLoop subscription rewards.
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-5">
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              Maximum Reward
            </p>
            <p className="mt-1.5 font-display text-base font-bold text-slate-950 dark:text-white">
              {MAX_COMBINED_REWARD_MONTHS} Months Free Total
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Maximum 11 months free subscription in total from weekly and monthly wins combined.
            </p>
          </div>
        </div>

        {/* Configurable Yearly Grand Prize Card */}
        <div className="mt-4 rounded-2xl breakloop-gradient-bg text-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/85">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Award className="w-4 h-4" />
              <span>{prizeConfig.seasonLabel}</span>
            </span>
            <span className="font-semibold">{prizeConfig.rewardValue}</span>
          </div>
          <h3 className="mt-2 font-display text-lg sm:text-xl font-bold">
            {prizeConfig.title}
          </h3>
          <p className="mt-1 text-sm text-white/90">{prizeConfig.subtitle}</p>
          <p className="mt-2 text-xs text-white/85">
            After reaching 11 months, students cannot participate in future weekly or monthly prize rounds, but they can still participate in the yearly leaderboard. Yearly XP keeps increasing from all eligible learning and competition activity.
          </p>
          <ul className="mt-4 space-y-1.5 text-xs text-white/90">
            {prizeConfig.highlights.map((h) => (
              <li key={h} className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Combined Subscription Limit & Examples */}
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Combined Limit &amp; Yearly Independence</span>
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-slate-950 dark:text-white">
              Your Competition &amp; Reward Tracker
            </h2>
          </div>

          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {rewardSummary.totalRewardMonths} / {MAX_COMBINED_REWARD_MONTHS} free months earned
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Weekly Wins</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-950 dark:text-white tabular-nums">
              {rewardSummary.weeklyWins} ({rewardSummary.weeklyRewardMonths} mo)
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Monthly Wins</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-950 dark:text-white tabular-nums">
              {rewardSummary.monthlyWins} ({rewardSummary.monthlyRewardMonths} mo)
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Remaining Cap</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-950 dark:text-white tabular-nums">
              {rewardSummary.remainingRewardMonths} mo left
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Accumulated Yearly XP</p>
            <p className="mt-1 font-mono text-base font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
              {yearlyTotalXp.toLocaleString()} XP
            </p>
          </div>
        </div>

        <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
          <div className="py-3.5">
            <p className="font-semibold text-slate-900 dark:text-white">
              01. Combined 11-Month Subscription Limit
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Weekly and monthly rewards are added together up to a maximum of 11 free months (for example: 2 weekly + 1 monthly = 2 months; 6 weekly + 2 monthly = 5 months; 10 weekly + 6 monthly = 11 months). If you are close to 11 months, only the remaining months needed to reach 11 are awarded—never more than 11.
            </p>
          </div>
          <div className="py-3.5">
            <p className="font-semibold text-slate-900 dark:text-white">
              02. Prize Round Limit at 11 Months
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Once a student reaches 11 months of free subscription rewards, they cannot participate in future weekly or monthly prize rounds.
            </p>
          </div>
          <div className="py-3.5">
            <p className="font-semibold text-slate-900 dark:text-white">
              03. Yearly Leaderboard &amp; Simultaneous XP
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Weekly and monthly reward limits never affect yearly leaderboard participation. XP earned from weekly and monthly competitions increases your yearly XP simultaneously, keeps accumulating throughout the year, and never resets after winning a weekly or monthly round.
            </p>
          </div>
        </div>
      </section>

      {/* Subscription Duration & Automatic Refund Status */}
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <CreditCard className="w-4 h-4" />
              <span>Subscription &amp; Refund</span>
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-slate-950 dark:text-white">
              Subscription Stacking &amp; Refund Status
            </h2>
          </div>

          {onUpdateSubscriptionPlan && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              {([0, 6, 12] as const).map((months) => (
                <button
                  key={months}
                  type="button"
                  onClick={() => onUpdateSubscriptionPlan(months)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    subscriptionSummary.activePaidMonths === months
                      ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {months === 0 ? 'No Paid Plan' : `${months}m Paid`}
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          Free reward months are added right after your active paid subscription ends. If active paid time plus free rewards reaches {SUBSCRIPTION_ANNUAL_CAP_MONTHS} months at once, any extra paid subscription months beyond {SUBSCRIPTION_ANNUAL_CAP_MONTHS} months are automatically calculated for refund after your current subscription period ends—without duplicate refunds.
        </p>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Subscription Duration</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-950 dark:text-white tabular-nums">
              {subscriptionSummary.totalDurationMonths} months
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {subscriptionSummary.activePaidMonths}m paid + {subscriptionSummary.freeRewardMonths}m free
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Reward Months Queued</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-950 dark:text-white tabular-nums">
              {subscriptionSummary.freeRewardMonths} months
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {subscriptionSummary.activePaidMonths > 0
                ? `Starts ${new Date(subscriptionSummary.freeMonthsStartAt).toLocaleDateString()}`
                : 'Starts immediately'}
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Eligible Refund</p>
            <p className="mt-1 font-mono text-base font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
              ₹{subscriptionSummary.pendingRefundAmountInr.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {subscriptionSummary.extraPaidMonthsTotal} extra paid mo
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/70 dark:border-slate-800 p-3.5">
            <p className="text-slate-500 dark:text-slate-400">Refund Status</p>
            <p className="mt-1 text-xs font-semibold text-slate-950 dark:text-white">
              {subscriptionSummary.refundStatus}
            </p>
          </div>
        </div>

        {refundFeedback && (
          <p role="status" className="mt-3 text-xs font-medium text-indigo-600 dark:text-indigo-400">
            {refundFeedback}
          </p>
        )}

        {subscriptionSummary.pendingRefundMonths > 0 && onProcessRefund && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Refund of ₹{subscriptionSummary.pendingRefundAmountInr.toLocaleString()} ({subscriptionSummary.pendingRefundMonths} extra paid month
              {subscriptionSummary.pendingRefundMonths > 1 ? 's' : ''}) processes after your paid plan ends on{' '}
              {new Date(subscriptionState.currentPeriodEndsAt).toLocaleDateString()}.
            </span>
            <button
              type="button"
              onClick={handleRefundAction}
              className="min-h-[40px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              Confirm Refund Schedule
            </button>
          </div>
        )}
      </section>

      {/* Reward Claim History */}
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <Gift className="w-4 h-4" />
              <span>Your Milestones</span>
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-slate-950 dark:text-white">
              Reward Claim History
            </h2>
          </div>

          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            {competitionProgress.weeklyWins} Weekly · {competitionProgress.monthlyWins} Monthly ·{' '}
            {rewardSummary.totalRewardMonths}/{MAX_COMBINED_REWARD_MONTHS} mo ·{' '}
            {competitionProgress.yearlyWins} Yearly
          </div>
        </div>

        {claimFeedback && (
          <p
            role="status"
            className="mt-3 text-xs font-medium text-indigo-600 dark:text-indigo-400"
          >
            {claimFeedback}
          </p>
        )}

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {claims.length === 0 ? (
            <p className="py-4 text-sm text-slate-500 dark:text-slate-400">
              No rewards earned yet. Complete study sessions, flashcards, and MCQs to climb the weekly, monthly, and yearly boards.
            </p>
          ) : (
            claims.map((claim) => (
              <div
                key={claim.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-950 dark:text-white">
                    {claim.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {claim.period} competition · +{claim.rewardMonths} free month ·{' '}
                    {new Date(claim.earnedAt).toLocaleDateString()} · {claim.status}
                  </p>
                </div>

                {claim.status === 'Available' ? (
                  <button
                    type="button"
                    onClick={() => handleClaim(claim.rewardKey)}
                    className="min-h-[40px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer self-start sm:self-auto whitespace-nowrap"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    <span>Claim Reward</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Claimed</span>
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Reset Schedule & Anti-Cheating Policy */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6">
          <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
            <CalendarClock className="w-4 h-4" />
            <span>Reset Schedule</span>
          </div>
          <h3 className="mt-2 font-display text-lg font-bold text-slate-950 dark:text-white">
            Competition Resets
          </h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>Weekly Leaderboard: Resets every Monday at 00:00 local time.</li>
            <li>Monthly Leaderboard: Resets on the 1st of every calendar month.</li>
            <li>Yearly Leaderboard: Accumulates all year and never resets on weekly or monthly wins.</li>
          </ul>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6">
          <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
            <ShieldAlert className="w-4 h-4" />
            <span>Fair Play Policy</span>
          </div>
          <h3 className="mt-2 font-display text-lg font-bold text-slate-950 dark:text-white">
            Anti-Farming &amp; XP Integrity
          </h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>Study sessions are capped at {DAILY_SESSION_XP_CAP} verified sessions/day.</li>
            <li>MCQ practice XP is capped at {DAILY_MCQ_XP_CAP} questions/day.</li>
            <li>Flashcard XP counts each unique card once—repeatedly toggling cards awards zero extra XP.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
