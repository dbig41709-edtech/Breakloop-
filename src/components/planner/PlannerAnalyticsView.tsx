import { BarChart3, CheckCircle2, Cpu, ShieldCheck, Sparkles } from 'lucide-react';
import type {
  AiPlannerActionType,
  AiUsageLedgerSummary,
  AiUsageRecordRow,
  StudyPlannerState,
} from '../../types/planner';
import { computePlannerAnalytics } from '../../utils/plannerEngine';

interface PlannerAnalyticsViewProps {
  state: StudyPlannerState;
  weekStartIso: string;
  usage: AiUsageLedgerSummary | null;
  usageRecords?: AiUsageRecordRow[];
  usageLoading?: boolean;
  usageError?: string | null;
  aiLoading: boolean;
  onGenerateInsights: () => void;
}

const ACTION_LABELS: Record<AiPlannerActionType, string> = {
  monthly_plan: 'Monthly Plan',
  weekly_plan: 'Weekly Plan',
  backlog_revision_strategy: 'Backlog & Revision',
  progress_insights: 'Progress Insights',
  smart_replan: 'Smart Replan',
};

export function PlannerAnalyticsView({
  state,
  weekStartIso,
  usage,
  usageRecords = [],
  usageLoading = false,
  usageError = null,
  aiLoading,
  onGenerateInsights,
}: PlannerAnalyticsViewProps) {
  const analytics = computePlannerAnalytics(state, weekStartIso);
  const insightsRemaining = usage
    ? Math.max(
        0,
        (usage.limitsByAction.progress_insights ?? 3) -
          (usage.countsByAction.progress_insights ?? 0)
      )
    : 3;
  const maxDayHrs = Math.max(
    1,
    ...analytics.weekDays.map((d) => Math.max(d.plannedHours, d.actualHours))
  );

  const budgetPct = usage
    ? Math.min(100, Math.round((usage.estimatedCostInr / usage.monthlyBudgetInr) * 100))
    : 0;
  const recordsToShow = usageRecords.length > 0 ? usageRecords : (usage?.records ?? []);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Planned vs Actual</p>
          <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">
            {analytics.actualWeekHours}h{' '}
            <span className="text-sm font-medium text-slate-400">
              / {analytics.plannedWeekHours}h
            </span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">This week</p>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Monthly Target</p>
          <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400">
            {analytics.monthlyCompletionPct}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {analytics.completedMonthlyChapters}/{state.monthlyPlan.targetChapterCount} chapters
          </p>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Revision Consistency</p>
          <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">
            {analytics.revisionConsistencyPct}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {analytics.totalRevisionsCompleted} completed
          </p>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Backlog Cleared</p>
          <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums text-slate-950 dark:text-white">
            {analytics.backlogReductionPct}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {analytics.clearedBacklog}/{analytics.totalBacklog} items
          </p>
        </div>
      </section>

      {/* Planned vs Actual Weekly Chart + Subject Progress */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Weekly Consistency (Planned vs Actual)</span>
              </h3>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Calculated locally · 0 API calls
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2.5 items-end h-44 pt-4">
            {analytics.weekDays.map((d) => {
              const plannedH = Math.round((d.plannedHours / maxDayHrs) * 100);
              const actualH = Math.round((d.actualHours / maxDayHrs) * 100);
              return (
                <div key={d.iso} className="flex flex-col items-center h-full justify-end gap-1.5">
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {d.actualHours}h
                  </span>
                  <div className="w-full max-w-[34px] flex-1 flex items-end gap-1 justify-center">
                    <div
                      title={`Planned ${d.plannedHours}h`}
                      style={{ height: `${Math.max(8, plannedH)}%` }}
                      className="w-2.5 rounded-t-md bg-slate-200 dark:bg-slate-800"
                    />
                    <div
                      title={`Actual ${d.actualHours}h`}
                      style={{ height: `${Math.max(8, actualH)}%` }}
                      className="w-2.5 rounded-t-md breakloop-gradient-bg"
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Subject-Wise Progress */}
        <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <h3 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white">
            Subject-Wise Progress
          </h3>

          <div className="space-y-4">
            {analytics.subjectStats.map((s) => (
              <div key={s.subject}>
                <div className="flex items-center justify-between text-xs font-medium tabular-nums">
                  <span className="text-slate-800 dark:text-slate-100 font-semibold">
                    {s.subject}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {s.chaptersDone}/{s.chaptersTotal} chapters · {s.pct}%
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${s.pct}%` }}
                    className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* 28-Day Consistency Heatmap */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2.5">
              28-Day Study Consistency Heatmap
            </p>
            <div className="grid grid-cols-7 gap-1.5">
              {analytics.heatmapDays.map((cell) => {
                const bg =
                  cell.level === 3
                    ? 'bg-indigo-600 dark:bg-indigo-500'
                    : cell.level === 2
                      ? 'bg-indigo-400/80 dark:bg-indigo-600/80'
                      : cell.level === 1
                        ? 'bg-indigo-200 dark:bg-indigo-900/60'
                        : 'bg-slate-100 dark:bg-slate-800/70';
                return (
                  <div
                    key={cell.iso}
                    title={`${cell.iso}: ${cell.dayDone} completed tasks`}
                    className={`h-5 rounded-md ${bg}`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* AI Insights + Strict ₹5/Month Budget & Token Meter */}
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <Cpu className="w-4 h-4" />
              <span>AI Insights &amp; Monthly Cost Control</span>
            </div>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-950 dark:text-white">
              Gemini AI Usage &amp; Personalized Insights
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {usage?.geminiConfigured
                ? `Connected to ${usage.model} · Strict ₹${usage.monthlyBudgetInr.toFixed(2)}/month budget guard active`
                : 'Gemini server key not configured · Running local rule-based planner without fake AI usage'}
            </p>
          </div>

          <button
            type="button"
            disabled={aiLoading}
            onClick={onGenerateInsights}
            className="min-h-[42px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {aiLoading
                ? 'Generating Insights...'
                : `AI Progress Insights (${insightsRemaining}/3 left)`}
            </span>
          </button>
        </div>

        {/* Budget & Token Ledger */}
        <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
          {usageLoading && !usage ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Loading AI usage records from Supabase...
            </p>
          ) : usage ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>
                    {usage.monthKey} Estimated Spend: ₹{usage.estimatedCostInr.toFixed(4)} / ₹
                    {usage.monthlyBudgetInr.toFixed(2)}
                  </span>
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {usage.apiCalls} API calls · {usage.inputTokens.toLocaleString()} in /{' '}
                  {usage.outputTokens.toLocaleString()} out tokens
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${budgetPct}%` }}
                  className="h-full rounded-full breakloop-gradient-bg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  Monthly Plan: {usage.countsByAction.monthly_plan}/
                  {usage.limitsByAction.monthly_plan}
                </span>
                <span>
                  Weekly Plans: {usage.countsByAction.weekly_plan}/
                  {usage.limitsByAction.weekly_plan}
                </span>
                <span>
                  Backlog/Revision: {usage.countsByAction.backlog_revision_strategy}/
                  {usage.limitsByAction.backlog_revision_strategy}
                </span>
                <span>
                  Insights: {usage.countsByAction.progress_insights}/
                  {usage.limitsByAction.progress_insights}
                </span>
                <span>
                  Smart Replan: {usage.countsByAction.smart_replan}/
                  {usage.limitsByAction.smart_replan}
                </span>
              </div>

              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  <span>Recent AI Usage History</span>
                  {usageLoading && (
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      Refreshing...
                    </span>
                  )}
                </div>

                {recordsToShow.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No AI usage records logged for {usage.monthKey} yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                    {recordsToShow.slice(0, 6).map((row) => (
                      <div
                        key={row.id}
                        className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {ACTION_LABELS[row.action_type] ?? row.action_type}
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">
                            {row.model}
                            {row.cached ? ' · Cached' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
                            {row.input_tokens.toLocaleString()} in /{' '}
                            {row.output_tokens.toLocaleString()} out
                          </span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            ₹{Number(row.estimated_cost_inr).toFixed(4)}
                          </span>
                          <span>{new Date(row.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No AI usage records available yet for {state.monthlyPlan.monthKey}.
            </p>
          )}

          {usageError && (
            <p className="text-xs text-amber-700 dark:text-amber-300">{usageError}</p>
          )}
        </div>

        {/* Personalized Recommendations Feed */}
        {state.recommendations.length > 0 && (
          <div className="space-y-3">
            {state.recommendations.slice(0, 4).map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-950 dark:text-white">
                    {rec.title}
                  </p>
                  <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                    {rec.source === 'gemini'
                      ? `Gemini AI (${rec.model ?? 'flash-lite'})`
                      : 'Local Rule Engine (Demo)'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {rec.summary}
                </p>
                {rec.bullets.length > 0 && (
                  <ul className="mt-2.5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {rec.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
