// Supabase Edge Function: ai-planner
// Architecture: BreakLoop Frontend -> Supabase Edge Function -> Gemini API
// Secrets (configure in Supabase Dashboard -> Edge Functions -> Secrets):
//   GEMINI_API_KEY
//   GEMINI_MODEL (optional, defaults to gemini-3.5-flash-lite)
// Built-in Supabase Edge runtime env vars:
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type AiPlannerActionType =
  | 'monthly_plan'
  | 'weekly_plan'
  | 'backlog_revision_strategy'
  | 'progress_insights'
  | 'smart_replan';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const MONTHLY_BUDGET_INR = 5.0;
const PRIORITY_RESERVE_INR = 1.25;
const USD_TO_INR = 92.5;

const MONTHLY_ACTION_LIMITS: Record<AiPlannerActionType, number> = {
  monthly_plan: 1,
  weekly_plan: 4,
  backlog_revision_strategy: 3,
  progress_insights: 3,
  smart_replan: 3,
};

function getAllowedEdgeOrigins(): Set<string> {
  const allowed = new Set<string>();
  const raw = [
    Deno.env.get('APP_URL') ?? '',
    Deno.env.get('ALLOWED_ORIGINS') ?? '',
  ]
    .join(',')
    .split(',');

  for (const entry of raw) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        allowed.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed origin values
    }
  }
  return allowed;
}

function resolveCorsHeaders(req: Request): { headers: Record<string, string>; forbidden: boolean } {
  const origin = req.headers.get('Origin')?.trim() ?? '';
  const baseHeaders: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Vary': 'Origin',
  };

  if (!origin) {
    return { headers: baseHeaders, forbidden: false };
  }

  let normalizedOrigin = '';
  try {
    normalizedOrigin = new URL(origin).origin.toLowerCase();
  } catch {
    return { headers: baseHeaders, forbidden: true };
  }

  const allowlist = getAllowedEdgeOrigins();
  const isLocalhost =
    normalizedOrigin === 'http://localhost:3000' ||
    normalizedOrigin === 'http://127.0.0.1:3000';

  if (allowlist.size === 0 ? !isLocalhost : !allowlist.has(normalizedOrigin) && !isLocalhost) {
    return { headers: baseHeaders, forbidden: true };
  }

  return {
    headers: {
      ...baseHeaders,
      'Access-Control-Allow-Origin': origin,
    },
    forbidden: false,
  };
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string> = {}
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function getRatesUsdPer1M(model: string) {
  const lower = model.toLowerCase();
  if (lower.includes('2.5-flash-lite')) return { input: 0.1, output: 0.4 };
  if (lower.includes('3.1-flash-lite')) return { input: 0.25, output: 1.5 };
  return { input: 0.3, output: 2.5 };
}

function computeCostInr(inputTokens: number, outputTokens: number, model: string): number {
  const rates = getRatesUsdPer1M(model);
  const cost =
    (Math.max(0, inputTokens) / 1_000_000) * (rates.input * USD_TO_INR) +
    (Math.max(0, outputTokens) / 1_000_000) * (rates.output * USD_TO_INR);
  return Number(cost.toFixed(6));
}

function buildSystemInstruction(actionType: AiPlannerActionType): string {
  switch (actionType) {
    case 'monthly_plan':
      return 'You are a NEET academic study planner. Return strict JSON: {"weeklyFocusSummary": string[4], "recommendedChapterIds": string[], "summary": string, "bullets": string[3]}. Use only provided candidate chapter IDs and realistic dailyHours.';
    case 'weekly_plan':
      return 'You are a NEET weekly scheduler. Return strict JSON: {"summary": string, "bullets": string[3], "tasks": [{"title": string, "subject": "Physics"|"Chemistry"|"Biology"|"Strategy", "category": "chapter"|"lecture"|"ncert"|"dpp"|"pyq"|"revision"|"mock", "dayOffset": 0..6, "durationMinutes": number, "priority": "high"|"medium"|"low"}]}. Respect dailyHours.';
    case 'backlog_revision_strategy':
      return 'You are a NEET backlog and revision strategist. Return strict JSON: {"title": string, "summary": string, "bullets": string[3..4]} based only on the provided student summary.';
    case 'progress_insights':
      return 'You are a NEET preparation analyst. Return strict JSON: {"title": string, "summary": string, "bullets": string[3]} using only the provided metrics.';
    case 'smart_replan':
      return 'You are a NEET schedule optimizer. Return strict JSON: {"summary": string, "reason": string, "bullets": string[3], "reassignments": [{"taskId": string, "dayOffset": 0..7}]} referencing only provided incomplete task IDs.';
  }
}

Deno.serve(async (req) => {
  const { headers: corsHeaders, forbidden } = resolveCorsHeaders(req);
  if (forbidden) {
    return jsonResponse(403, { ok: false, errorCode: 'CORS_FORBIDDEN', message: 'Origin not allowed.' }, corsHeaders);
  }
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const geminiApiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
  const model = (Deno.env.get('GEMINI_MODEL') ?? '').trim() || DEFAULT_MODEL;

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(500, {
      ok: false,
      errorCode: 'SERVER_MISCONFIGURED',
      message: 'Supabase Edge Function environment variables are incomplete.',
    }, corsHeaders);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse(401, {
      ok: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Sign in with your BreakLoop student account to access cloud AI planning.',
    }, corsHeaders);
  }

  // Verify student JWT using user-scoped client (never trust client-submitted studentId)
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return jsonResponse(401, {
      ok: false,
      errorCode: 'UNAUTHORIZED',
      message: 'Your session has expired. Please sign in again.',
    }, corsHeaders);
  }

  const userId = userData.user.id;
  const adminClient = createClient(supabaseUrl, serviceRoleKey);
  const url = new URL(req.url);
  const now = new Date();
  const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const monthParam = url.searchParams.get('monthKey');
  const currentMonthKey =
    monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : defaultMonth;

  async function loadUsageSummary(monthKey: string) {
    const [{ data: budgetRow }, { data: records }] = await Promise.all([
      adminClient
        .from('ai_monthly_budgets')
        .select('*')
        .eq('user_id', userId)
        .eq('month_key', monthKey)
        .maybeSingle(),
      adminClient
        .from('ai_usage_records')
        .select('action_type, input_tokens, output_tokens, estimated_cost_inr')
        .eq('user_id', userId)
        .eq('month_key', monthKey),
    ]);

    const countsByAction: Record<AiPlannerActionType, number> = {
      monthly_plan: 0,
      weekly_plan: 0,
      backlog_revision_strategy: 0,
      progress_insights: 0,
      smart_replan: 0,
    };
    let inputTokens = 0;
    let outputTokens = 0;
    let estimatedCostInr = 0;
    let apiCalls = 0;

    for (const r of records ?? []) {
      const a = r.action_type as AiPlannerActionType;
      if (a in countsByAction) countsByAction[a] += 1;
      inputTokens += Number(r.input_tokens ?? 0);
      outputTokens += Number(r.output_tokens ?? 0);
      estimatedCostInr += Number(r.estimated_cost_inr ?? 0);
      apiCalls += 1;
    }

    const monthlyBudgetInr = Number(budgetRow?.monthly_budget_inr ?? MONTHLY_BUDGET_INR);
    const totalCost = Number((budgetRow?.total_cost_inr ?? estimatedCostInr).toFixed(6));

    return {
      monthKey,
      geminiConfigured: geminiApiKey.length > 0,
      model,
      monthlyBudgetInr,
      inputTokens,
      outputTokens,
      apiCalls,
      estimatedCostInr: totalCost,
      remainingBudgetInr: Number(Math.max(0, monthlyBudgetInr - totalCost).toFixed(6)),
      countsByAction,
      limitsByAction: MONTHLY_ACTION_LIMITS,
    };
  }

  if (req.method === 'GET' || url.pathname.endsWith('/status')) {
    const usage = await loadUsageSummary(currentMonthKey);
    return jsonResponse(200, { ok: true, usage }, corsHeaders);
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { ok: false, message: 'Method not allowed' }, corsHeaders);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(400, {
      ok: false,
      errorCode: 'INVALID_INPUT',
      message: 'Malformed JSON body.',
    }, corsHeaders);
  }

  const actionType = body.actionType as AiPlannerActionType;
  const monthKey =
    typeof body.monthKey === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(body.monthKey)
      ? body.monthKey
      : currentMonthKey;
  const compactContext = body.compactContext;

  if (!(actionType in MONTHLY_ACTION_LIMITS) || !compactContext || typeof compactContext !== 'object') {
    return jsonResponse(400, {
      ok: false,
      errorCode: 'INVALID_INPUT',
      message: 'Valid actionType and compactContext object are required.',
    }, corsHeaders);
  }

  const serializedContext = JSON.stringify(compactContext);
  if (serializedContext.length > 8192) {
    return jsonResponse(413, {
      ok: false,
      errorCode: 'INVALID_INPUT',
      message: 'Context payload exceeds 8 KB compact cap.',
    }, corsHeaders);
  }

  const usage = await loadUsageSummary(monthKey);
  if (!geminiApiKey) {
    return jsonResponse(503, {
      ok: false,
      errorCode: 'GEMINI_NOT_CONFIGURED',
      usage,
      message: 'GEMINI_API_KEY is not configured in Supabase Edge Function secrets.',
    }, corsHeaders);
  }

  if (usage.estimatedCostInr >= usage.monthlyBudgetInr) {
    return jsonResponse(429, {
      ok: false,
      errorCode: 'BUDGET_LIMIT_REACHED',
      usage,
      message: `Monthly ₹${usage.monthlyBudgetInr.toFixed(0)} AI budget limit reached.`,
    }, corsHeaders);
  }

  const isPriorityAction = actionType === 'monthly_plan' || actionType === 'weekly_plan';
  if (!isPriorityAction && usage.remainingBudgetInr <= PRIORITY_RESERVE_INR) {
    return jsonResponse(429, {
      ok: false,
      errorCode: 'PRIORITY_RESERVE_BLOCKED',
      usage,
      message: 'Remaining AI budget is reserved for Monthly & Weekly plans.',
    }, corsHeaders);
  }

  if (usage.countsByAction[actionType] >= MONTHLY_ACTION_LIMITS[actionType]) {
    return jsonResponse(429, {
      ok: false,
      errorCode: 'QUOTA_LIMIT_REACHED',
      usage,
      message: `Monthly call limit reached for ${actionType.replaceAll('_', ' ')}.`,
    }, corsHeaders);
  }

  // Call Gemini REST generateContent from Edge Function (API key stays server-side)
  const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

  const geminiRes = await fetch(geminiEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: buildSystemInstruction(actionType) }] },
      contents: [{ role: 'user', parts: [{ text: serializedContext }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.3,
        maxOutputTokens: 1200,
      },
    }),
  });

  if (!geminiRes.ok) {
    return jsonResponse(502, {
      ok: false,
      errorCode: geminiRes.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_ERROR',
      usage,
      message: 'Gemini API request failed from Edge Function. Existing plan was kept unchanged.',
    }, corsHeaders);
  }

  const geminiJson = (await geminiRes.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
    };
  };

  const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  let parsedData: unknown;
  try {
    parsedData = JSON.parse(rawText);
  } catch {
    return jsonResponse(502, {
      ok: false,
      errorCode: 'INVALID_AI_RESPONSE',
      usage,
      message: 'Gemini returned invalid JSON.',
    }, corsHeaders);
  }

  const inputTokens = geminiJson.usageMetadata?.promptTokenCount ?? Math.ceil(serializedContext.length / 4);
  const outputTokens =
    (geminiJson.usageMetadata?.candidatesTokenCount ?? Math.ceil(rawText.length / 4)) +
    (geminiJson.usageMetadata?.thoughtsTokenCount ?? 0);
  const costInr = computeCostInr(inputTokens, outputTokens, model);

  // Record usage & update budget server-side via service_role client
  await adminClient.from('ai_usage_records').insert({
    user_id: userId,
    month_key: monthKey,
    action_type: actionType,
    model,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    estimated_cost_inr: costInr,
    cached: false,
  });

  await adminClient.from('ai_monthly_budgets').upsert(
    {
      user_id: userId,
      month_key: monthKey,
      monthly_budget_inr: MONTHLY_BUDGET_INR,
      total_cost_inr: Number((usage.estimatedCostInr + costInr).toFixed(6)),
      total_api_calls: usage.apiCalls + 1,
    },
    { onConflict: 'user_id,month_key' }
  );

  const updatedUsage = await loadUsageSummary(monthKey);
  return jsonResponse(200, {
    ok: true,
    source: 'gemini',
    model,
    cached: false,
    costInr,
    data: parsedData,
    usage: updatedUsage,
  }, corsHeaders);
});
