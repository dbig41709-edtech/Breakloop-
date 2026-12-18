import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AiPlannerActionType,
  AiUsageLedgerSummary,
  AiUsageRecordRow,
} from '../src/types/planner.ts';
import {
  DEFAULT_GEMINI_MODEL,
  invokePlannerGemini,
  resolveGeminiConfig,
} from './geminiService.ts';
import { sanitizeServerText } from './securityMiddleware.ts';

function sanitizeContextValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return null;
  if (typeof value === 'string') {
    return sanitizeServerText(value, 600, true);
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 60).map((item) => sanitizeContextValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 40)) {
      const cleanKey = sanitizeServerText(k, 64);
      if (cleanKey) {
        out[cleanKey] = sanitizeContextValue(v, depth + 1);
      }
    }
    return out;
  }
  return undefined;
}

export const MONTHLY_BUDGET_INR = 5.0;
export const PRIORITY_RESERVE_INR = 1.25;

// USD to INR rate (Dec 2026 spot ~₹92.50)
const USD_TO_INR = 92.5;

function getModelRatesUsdPer1M(model: string): { input: number; output: number } {
  const lower = model.toLowerCase();
  if (lower.includes('2.5-flash-lite')) {
    return { input: 0.1, output: 0.4 };
  }
  if (lower.includes('3.1-flash-lite')) {
    return { input: 0.25, output: 1.5 };
  }
  if (lower.includes('3.5-flash-lite')) {
    return { input: 0.3, output: 2.5 };
  }
  return { input: 0.3, output: 2.5 };
}

export const MONTHLY_ACTION_LIMITS: Record<AiPlannerActionType, number> = {
  monthly_plan: 1,
  weekly_plan: 4,
  backlog_revision_strategy: 3,
  progress_insights: 3,
  smart_replan: 3,
};

const ACTION_PRIORITY: Record<AiPlannerActionType, number> = {
  monthly_plan: 1,
  weekly_plan: 2,
  backlog_revision_strategy: 3,
  progress_insights: 4,
  smart_replan: 5,
};

interface StoredCacheItem {
  data: unknown;
  createdAt: number;
  model: string;
}

interface CacheDiskFormat {
  cache: Record<string, StoredCacheItem>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const CACHE_FILE = path.join(DATA_DIR, 'ai-usage-ledger.json');
const inFlightRequests = new Map<string, Promise<AiEngineResponse>>();

export interface AiEngineResponse {
  ok: boolean;
  status: number;
  source?: 'gemini';
  model: string;
  cached?: boolean;
  data?: unknown;
  costInr?: number;
  usage: AiUsageLedgerSummary;
  usageRecordSaved?: boolean;
  usageRecordWarning?: string;
  errorCode?:
    | 'GEMINI_NOT_CONFIGURED'
    | 'BUDGET_LIMIT_REACHED'
    | 'PRIORITY_RESERVE_BLOCKED'
    | 'QUOTA_LIMIT_REACHED'
    | 'INVALID_INPUT'
    | 'API_KEY_ERROR'
    | 'RATE_LIMITED'
    | 'MODEL_NOT_FOUND'
    | 'UPSTREAM_TIMEOUT'
    | 'INVALID_AI_RESPONSE'
    | 'UPSTREAM_ERROR'
    | 'DATABASE_ERROR';
  message?: string;
}

function emptyActionCounts(): Record<AiPlannerActionType, number> {
  return {
    monthly_plan: 0,
    weekly_plan: 0,
    backlog_revision_strategy: 0,
    progress_insights: 0,
    smart_replan: 0,
  };
}

function readCacheDisk(): CacheDiskFormat {
  try {
    if (!fs.existsSync(CACHE_FILE)) {
      return { cache: {} };
    }
    const raw = fs.readFileSync(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CacheDiskFormat>;
    return { cache: parsed.cache ?? {} };
  } catch {
    return { cache: {} };
  }
}

function writeCacheEntry(fingerprint: string, item: StoredCacheItem): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const existing = readCacheDisk();
    existing.cache[fingerprint] = item;
    const entries = Object.entries(existing.cache);
    if (entries.length > 120) {
      entries.sort((a, b) => b[1].createdAt - a[1].createdAt);
      existing.cache = Object.fromEntries(entries.slice(0, 120));
    }
    fs.writeFileSync(CACHE_FILE, JSON.stringify(existing, null, 2), 'utf8');
  } catch {
    // Ignore cache write errors in restricted environments
  }
}

export function computeCostInr(
  inputTokens: number,
  outputTokens: number,
  model: string = DEFAULT_GEMINI_MODEL
): number {
  const rates = getModelRatesUsdPer1M(model);
  const inRateInr = rates.input * USD_TO_INR;
  const outRateInr = rates.output * USD_TO_INR;
  const cost =
    (Math.max(0, inputTokens) / 1_000_000) * inRateInr +
    (Math.max(0, outputTokens) / 1_000_000) * outRateInr;
  return Number(cost.toFixed(6));
}

function createFingerprint(
  userId: string,
  monthKey: string,
  model: string,
  actionType: AiPlannerActionType,
  compactContext: unknown
): string {
  return createHash('sha256')
    .update(JSON.stringify({ userId, monthKey, model, actionType, compactContext }))
    .digest('hex');
}

function summarizeUsageRecords(
  monthKey: string,
  records: AiUsageRecordRow[],
  budgetRow: {
    monthly_budget_inr?: number | string | null;
    total_cost_inr?: number | string | null;
  } | null
): AiUsageLedgerSummary {
  const cfg = resolveGeminiConfig();
  const countsByAction = emptyActionCounts();
  let inputTokens = 0;
  let outputTokens = 0;
  let totalCostFromRecords = 0;
  let apiCalls = 0;

  for (const row of records) {
    if (row.action_type in countsByAction) {
      countsByAction[row.action_type] += 1;
    }
    inputTokens += Number(row.input_tokens ?? 0);
    outputTokens += Number(row.output_tokens ?? 0);
    totalCostFromRecords += Number(row.estimated_cost_inr ?? 0);
    apiCalls += 1;
  }

  const monthlyBudgetInr = Math.min(
    MONTHLY_BUDGET_INR,
    Math.max(0, Number(budgetRow?.monthly_budget_inr ?? MONTHLY_BUDGET_INR))
  );
  const budgetTotalCost = Number(budgetRow?.total_cost_inr ?? 0);
  const estimatedCostInr = Number(
    Math.max(totalCostFromRecords, budgetTotalCost).toFixed(6)
  );

  return {
    monthKey,
    geminiConfigured: cfg.configured,
    model: cfg.model,
    monthlyBudgetInr,
    inputTokens,
    outputTokens,
    apiCalls,
    estimatedCostInr,
    remainingBudgetInr: Number(
      Math.max(0, monthlyBudgetInr - estimatedCostInr).toFixed(6)
    ),
    countsByAction,
    limitsByAction: { ...MONTHLY_ACTION_LIMITS },
    records,
  };
}

export async function getUsageSummaryFromSupabase(
  dbClient: SupabaseClient,
  userId: string,
  monthKey: string
): Promise<{
  ok: boolean;
  usage: AiUsageLedgerSummary;
  error?: string;
}> {
  const [recordsRes, budgetRes] = await Promise.all([
    dbClient
      .from('ai_usage_records')
      .select(
        'id, user_id, month_key, action_type, model, input_tokens, output_tokens, estimated_cost_inr, fingerprint, cached, created_at'
      )
      .eq('user_id', userId)
      .eq('month_key', monthKey)
      .order('created_at', { ascending: false })
      .limit(50),
    dbClient
      .from('ai_monthly_budgets')
      .select('monthly_budget_inr, total_cost_inr, total_api_calls')
      .eq('user_id', userId)
      .eq('month_key', monthKey)
      .maybeSingle(),
  ]);

  const firstErr = recordsRes.error || budgetRes.error;
  const rows: AiUsageRecordRow[] = (recordsRes.data ?? []).map((row) => ({
    id: String(row.id),
    user_id: String(row.user_id),
    month_key: String(row.month_key),
    action_type: row.action_type as AiPlannerActionType,
    model: String(row.model),
    input_tokens: Number(row.input_tokens ?? 0),
    output_tokens: Number(row.output_tokens ?? 0),
    estimated_cost_inr: Number(row.estimated_cost_inr ?? 0),
    fingerprint: row.fingerprint ? String(row.fingerprint) : null,
    cached: Boolean(row.cached),
    created_at: String(row.created_at),
  }));

  const usage = summarizeUsageRecords(monthKey, rows, budgetRes.data);
  if (firstErr) {
    return {
      ok: false,
      usage,
      error: firstErr.message,
    };
  }
  return { ok: true, usage };
}

export async function runAiPlannerAction(input: {
  userId: string;
  monthKey: string;
  actionType: AiPlannerActionType;
  compactContext: Record<string, unknown>;
  userClient: SupabaseClient;
  adminClient?: SupabaseClient | null;
}): Promise<AiEngineResponse> {
  const { userId, monthKey, actionType, compactContext, userClient, adminClient } = input;
  const cfg = resolveGeminiConfig();
  const readClient = adminClient ?? userClient;

  const sanitizedContext = sanitizeContextValue(compactContext) as Record<string, unknown>;

  const dbBefore = await getUsageSummaryFromSupabase(readClient, userId, monthKey);
  if (!dbBefore.ok) {
    console.error('[aiPlannerEngine] usage lookup failed:', dbBefore.error ?? 'unknown');
    return {
      ok: false,
      status: 503,
      model: cfg.model,
      usage: dbBefore.usage,
      errorCode: 'DATABASE_ERROR',
      message: 'Unable to verify AI usage ledger right now. Please try again shortly.',
    };
  }

  const usageBefore = dbBefore.usage;

  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      model: cfg.model,
      usage: usageBefore,
      errorCode: 'GEMINI_NOT_CONFIGURED',
      message:
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to run Gemini AI.',
    };
  }

  const fingerprint = createFingerprint(
    userId,
    monthKey,
    cfg.model,
    actionType,
    sanitizedContext
  );

  // Return cached response if identical context was already generated
  const disk = readCacheDisk();
  const cached = disk.cache[fingerprint];
  if (cached) {
    return {
      ok: true,
      status: 200,
      source: 'gemini',
      model: cached.model,
      cached: true,
      data: cached.data,
      costInr: 0,
      usage: usageBefore,
      usageRecordSaved: true,
    };
  }

  // Enforce strict monthly ₹5 budget cap & action quotas from real Supabase records
  if (usageBefore.estimatedCostInr >= usageBefore.monthlyBudgetInr) {
    return {
      ok: false,
      status: 429,
      model: cfg.model,
      usage: usageBefore,
      errorCode: 'BUDGET_LIMIT_REACHED',
      message:
        'Monthly ₹5.00 AI budget limit reached for this student. Saved plans and manual editing remain active.',
    };
  }

  const priority = ACTION_PRIORITY[actionType];
  if (priority >= 4 && usageBefore.remainingBudgetInr <= PRIORITY_RESERVE_INR) {
    return {
      ok: false,
      status: 429,
      model: cfg.model,
      usage: usageBefore,
      errorCode: 'PRIORITY_RESERVE_BLOCKED',
      message:
        'Remaining AI budget is reserved for priority monthly and weekly planning.',
    };
  }

  const usedCount = usageBefore.countsByAction[actionType] ?? 0;
  const maxCount = MONTHLY_ACTION_LIMITS[actionType];
  if (usedCount >= maxCount) {
    return {
      ok: false,
      status: 429,
      model: cfg.model,
      usage: usageBefore,
      errorCode: 'QUOTA_LIMIT_REACHED',
      message: `Monthly limit of ${maxCount} AI generation${maxCount > 1 ? 's' : ''} for this action has been reached.`,
    };
  }

  // Deduplicate in-flight concurrent requests with identical fingerprint
  const existingPromise = inFlightRequests.get(fingerprint);
  if (existingPromise) {
    return existingPromise;
  }

  const execution = (async (): Promise<AiEngineResponse> => {
    try {
      const outcome = await invokePlannerGemini({
        apiKey: cfg.apiKey,
        model: cfg.model,
        actionType,
        compactContext: sanitizedContext,
      });

      if (!outcome.ok) {
        return {
          ok: false,
          status: outcome.status,
          model: cfg.model,
          usage: usageBefore,
          errorCode: outcome.errorCode,
          message: outcome.message,
        };
      }

      const callCostInr = computeCostInr(
        outcome.inputTokens,
        outcome.outputTokens,
        outcome.model
      );

      // Avoid inserting duplicate fingerprint rows in public.ai_usage_records
      const existingFingerprint = (usageBefore.records ?? []).some(
        (r) => r.fingerprint === fingerprint
      );

      let usageRecordSaved = true;
      let usageRecordWarning: string | undefined;

      if (!existingFingerprint) {
        const writeClient = adminClient ?? userClient;
        const { error: insertError } = await writeClient
          .from('ai_usage_records')
          .insert({
            user_id: userId,
            month_key: monthKey,
            action_type: actionType,
            model: outcome.model,
            input_tokens: outcome.inputTokens,
            output_tokens: outcome.outputTokens,
            estimated_cost_inr: callCostInr,
            fingerprint,
            cached: false,
          });

        if (insertError) {
          console.error('[aiPlannerEngine] usage insert failed:', insertError.code ?? 'unknown');
          usageRecordSaved = false;
          usageRecordWarning =
            insertError.code === '42501'
              ? 'Run the AI usage RLS INSERT SQL migration (or configure SUPABASE_SERVICE_ROLE_KEY) to log new rows to public.ai_usage_records.'
              : 'Could not record usage entry in the database.';
        } else if (adminClient) {
          await adminClient.from('ai_monthly_budgets').upsert(
            {
              user_id: userId,
              month_key: monthKey,
              monthly_budget_inr: MONTHLY_BUDGET_INR,
              total_cost_inr: Number((usageBefore.estimatedCostInr + callCostInr).toFixed(6)),
              total_api_calls: usageBefore.apiCalls + 1,
            },
            { onConflict: 'user_id,month_key' }
          );
        }
      }

      writeCacheEntry(fingerprint, {
        data: outcome.data,
        createdAt: Date.now(),
        model: outcome.model,
      });

      const refreshed = await getUsageSummaryFromSupabase(readClient, userId, monthKey);
      return {
        ok: true,
        status: 200,
        source: 'gemini',
        model: outcome.model,
        cached: false,
        data: outcome.data,
        costInr: callCostInr,
        usage: refreshed.usage,
        usageRecordSaved,
        usageRecordWarning,
      };
    } finally {
      inFlightRequests.delete(fingerprint);
    }
  })();

  inFlightRequests.set(fingerprint, execution);
  return execution;
}
