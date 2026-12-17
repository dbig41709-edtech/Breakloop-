import {
  CompetitionProgressState,
  RewardClaimRecord,
  StudentSubscriptionState,
} from '../types/leaderboard';
import { LeaderboardRulesContent } from './LeaderboardRulesContent';
import { ScreenHeader } from './ScreenHeader';

interface LeaderboardRulesScreenProps {
  competitionProgress: CompetitionProgressState;
  subscriptionState: StudentSubscriptionState;
  claims: RewardClaimRecord[];
  onClaimReward: (rewardKey: string) => boolean;
  onUpdateSubscriptionPlan?: (paidMonthsRemaining: number) => void;
  onProcessRefund?: (refundKey: string, refundMonths: number) => boolean;
  onBack: () => void;
  onOpenSettings: () => void;
}

export function LeaderboardRulesScreen({
  competitionProgress,
  subscriptionState,
  claims,
  onClaimReward,
  onUpdateSubscriptionPlan,
  onProcessRefund,
  onBack,
  onOpenSettings,
}: LeaderboardRulesScreenProps) {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="Rules & Rewards"
        subtitle="Eligibility, prizes & fair play"
        showBack
        onBack={onBack}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-10">
          <LeaderboardRulesContent
            competitionProgress={competitionProgress}
            subscriptionState={subscriptionState}
            claims={claims}
            onClaimReward={onClaimReward}
            onUpdateSubscriptionPlan={onUpdateSubscriptionPlan}
            onProcessRefund={onProcessRefund}
          />
        </div>
      </div>
    </div>
  );
}
