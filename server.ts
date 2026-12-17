import 'dotenv/config';
import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CompetitionProgressState,
  RewardClaimRecord,
  StudentSubscriptionState,
} from './src/types/leaderboard.ts';
import type { AiPlannerActionType } from './src/types/planner.ts';
import {
  calculateCombinedRewardMonths,
  calculateSubscriptionAndRefundSummary,
  hasDuplicateRefundKey,
  hasDuplicateRewardClaim,
} from './src/utils/leaderboardEligibility.ts';
import {
  getUsageSummaryFromSupabase,
  runAiPlannerAction,
} from './server/aiPlannerEngine.ts';
import { verifySupabaseAuthHeader } from './server/supabaseServer.ts';

const ALLOWED_ACTIONS = new Set<AiPlannerActionType>([
  'monthly_plan',
  'weekly_plan',
  'backlog_revision_strategy',
  'progress_insights',
  'smart_replan',
]);

function isValidMonthKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function defaultMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/planner/status', async (req, res) => {
    const auth = await verifySupabaseAuthHeader(req.headers.authorization);
    if (!auth.ok || !auth.userId || !auth.userClient) {
      res.status(auth.status ?? 401).json({
        ok: false,
        errorCode: 'UNAUTHORIZED',
        message: auth.message ?? 'Sign in required to inspect AI usage status.',
      });
      return;
    }

    const rawMonthKey = req.query.monthKey;
    const monthKey = isValidMonthKey(rawMonthKey) ? rawMonthKey : defaultMonthKey();
    const readClient = auth.adminClient ?? auth.userClient;
    const result = await getUsageSummaryFromSupabase(readClient, auth.userId, monthKey);

    if (!result.ok) {
      res.status(503).json({
        ok: false,
        errorCode: 'DATABASE_ERROR',
        message: result.error ?? 'Failed to load AI usage records from Supabase.',
        usage: result.usage,
      });
      return;
    }

    res.json({
      ok: true,
      usage: result.usage,
    });
  });

  app.post('/api/planner/ai', async (req, res) => {
    const auth = await verifySupabaseAuthHeader(req.headers.authorization);
    if (!auth.ok || !auth.userId || !auth.userClient) {
      res.status(auth.status ?? 401).json({
        ok: false,
        errorCode: 'UNAUTHORIZED',
        message: auth.message ?? 'Sign in with your BreakLoop account to run AI planning.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({
        ok: false,
        errorCode: 'INVALID_INPUT',
        message: 'Invalid JSON request body.',
      });
      return;
    }

    const { monthKey, actionType, compactContext } = body;

    if (!isValidMonthKey(monthKey)) {
      res.status(400).json({
        ok: false,
        errorCode: 'INVALID_INPUT',
        message: 'Valid YYYY-MM monthKey is required.',
      });
      return;
    }

    if (
      typeof actionType !== 'string' ||
      !ALLOWED_ACTIONS.has(actionType as AiPlannerActionType)
    ) {
      res.status(400).json({
        ok: false,
        errorCode: 'INVALID_INPUT',
        message: 'Unsupported AI planner actionType.',
      });
      return;
    }

    if (
      !compactContext ||
      typeof compactContext !== 'object' ||
      Array.isArray(compactContext)
    ) {
      res.status(400).json({
        ok: false,
        errorCode: 'INVALID_INPUT',
        message: 'compactContext object is required.',
      });
      return;
    }

    if (JSON.stringify(compactContext).length > 8192) {
      res.status(413).json({
        ok: false,
        errorCode: 'INVALID_INPUT',
        message: 'Context summary exceeds compact payload limit (8 KB).',
      });
      return;
    }

    const result = await runAiPlannerAction({
      userId: auth.userId,
      monthKey,
      actionType: actionType as AiPlannerActionType,
      compactContext: compactContext as Record<string, unknown>,
      userClient: auth.userClient,
      adminClient: auth.adminClient,
    });

    res.status(result.status).json(result);
  });

  app.post('/api/rewards/claim', async (req, res) => {
    const auth = await verifySupabaseAuthHeader(req.headers.authorization);
    if (!auth.ok || !auth.userId || !auth.userClient) {
      res.status(auth.status ?? 401).json({
        ok: false,
        message: auth.message ?? 'Sign in required to claim rewards.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const rewardKey = typeof body?.rewardKey === 'string' ? body.rewardKey.trim() : '';
    if (!rewardKey || rewardKey.length > 100) {
      res.status(400).json({ ok: false, message: 'Valid rewardKey is required.' });
      return;
    }

    const client = auth.adminClient ?? auth.userClient;
    const { data: row, error } = await client
      .from('student_rewards_state')
      .select('reward_claims')
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (error) {
      res.status(503).json({ ok: false, message: error.message });
      return;
    }

    const claims = Array.isArray(row?.reward_claims)
      ? (row.reward_claims as RewardClaimRecord[])
      : [];

    const target = claims.find((c) => c.rewardKey === rewardKey);
    if (!target || hasDuplicateRewardClaim(claims, rewardKey)) {
      res.status(409).json({
        ok: false,
        message: 'Reward is either unavailable or already claimed.',
      });
      return;
    }

    const nextClaims = claims.map((c) =>
      c.rewardKey === rewardKey ? { ...c, status: 'Claimed' as const } : c
    );

    const { error: updateErr } = await client
      .from('student_rewards_state')
      .update({ reward_claims: nextClaims })
      .eq('user_id', auth.userId);

    if (updateErr) {
      res.status(503).json({ ok: false, message: updateErr.message });
      return;
    }

    res.json({ ok: true, rewardClaims: nextClaims });
  });

  app.post('/api/rewards/refund', async (req, res) => {
    const auth = await verifySupabaseAuthHeader(req.headers.authorization);
    if (!auth.ok || !auth.userId || !auth.userClient) {
      res.status(auth.status ?? 401).json({
        ok: false,
        message: auth.message ?? 'Sign in required to schedule subscription refunds.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const refundKey = typeof body?.refundKey === 'string' ? body.refundKey.trim() : '';
    if (!refundKey || refundKey.length > 100) {
      res.status(400).json({ ok: false, message: 'Valid refundKey is required.' });
      return;
    }

    const client = auth.adminClient ?? auth.userClient;
    const { data: row, error } = await client
      .from('student_rewards_state')
      .select('competition_progress, subscription_state')
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (error) {
      res.status(503).json({ ok: false, message: error.message });
      return;
    }

    if (!row?.subscription_state || !row?.competition_progress) {
      res.status(404).json({ ok: false, message: 'No active subscription record found.' });
      return;
    }

    const comp = row.competition_progress as CompetitionProgressState;
    const sub = row.subscription_state as StudentSubscriptionState;
    const rewardSummary = calculateCombinedRewardMonths(
      comp.weeklyWins ?? 0,
      comp.monthlyWins ?? 0,
      comp.totalRewardMonths
    );
    const refundSummary = calculateSubscriptionAndRefundSummary(
      sub,
      rewardSummary.totalRewardMonths
    );

    if (refundSummary.pendingRefundMonths <= 0 || hasDuplicateRefundKey(sub, refundKey)) {
      res.status(409).json({
        ok: false,
        message: 'No pending refund months available or refund already scheduled.',
      });
      return;
    }

    const nextSub: StudentSubscriptionState = {
      ...sub,
      refundedPaidMonths: sub.refundedPaidMonths + refundSummary.pendingRefundMonths,
      processedRefundKeys: [...sub.processedRefundKeys, refundKey],
    };

    const { error: updateErr } = await client
      .from('student_rewards_state')
      .update({ subscription_state: nextSub })
      .eq('user_id', auth.userId);

    if (updateErr) {
      res.status(503).json({ ok: false, message: updateErr.message });
      return;
    }

    res.json({ ok: true, subscriptionState: nextSub });
  });

  // Admin-only server workflow for importing/updating shared NEET questions.
  // Students receive 401/403 and are also blocked at the Supabase RLS layer.
  app.post('/api/admin/questions/import', async (req, res) => {
    const auth = await verifySupabaseAuthHeader(req.headers.authorization);
    if (!auth.ok || !auth.userId) {
      res.status(auth.status ?? 401).json({
        ok: false,
        message: auth.message ?? 'Authentication required.',
      });
      return;
    }

    const adminIds = (process.env.ADMIN_USER_IDS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const hasAdminRole = auth.userAppMetadata?.role === 'admin';
    const isAllowlistedAdmin = adminIds.includes(auth.userId);

    const configuredSecret = (process.env.ADMIN_IMPORT_SECRET ?? '').trim();
    const providedSecretHeader = req.headers['x-admin-secret'];
    const providedSecret = typeof providedSecretHeader === 'string' ? providedSecretHeader.trim() : '';
    const hasValidSecret =
      configuredSecret.length > 0 &&
      providedSecret.length === configuredSecret.length &&
      timingSafeEqual(Buffer.from(providedSecret), Buffer.from(configuredSecret));

    if (!hasAdminRole && !isAllowlistedAdmin && !hasValidSecret) {
      res.status(403).json({
        ok: false,
        message: 'Forbidden: Only authorized BreakLoop administrators can import questions.',
      });
      return;
    }

    if (!auth.adminClient) {
      res.status(503).json({
        ok: false,
        message: 'Server SUPABASE_SERVICE_ROLE_KEY is required for admin question management.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const rawQuestions = Array.isArray(body?.questions) ? body.questions : null;
    if (!rawQuestions || rawQuestions.length === 0 || rawQuestions.length > 200) {
      res.status(400).json({
        ok: false,
        message: 'Provide a non-empty questions array (max 200 per request).',
      });
      return;
    }

    const validSubjects = new Set(['Physics', 'Chemistry', 'Biology', 'Strategy']);
    const validDifficulties = new Set(['Easy', 'Medium', 'Hard']);
    const rows: Array<Record<string, unknown>> = [];

    for (let i = 0; i < rawQuestions.length; i += 1) {
      const q = rawQuestions[i] as Record<string, unknown>;
      const questionText = typeof q?.questionText === 'string' ? q.questionText.trim() : '';
      const subject = typeof q?.subject === 'string' ? q.subject.trim() : '';
      const chapter = typeof q?.chapter === 'string' ? q.chapter.trim() : '';
      const difficulty = typeof q?.difficulty === 'string' ? q.difficulty.trim() : 'Medium';
      const options = Array.isArray(q?.options)
        ? q.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
        : [];
      const correctOption = Number(q?.correctOption);
      const correctAnswer = typeof q?.correctAnswer === 'string' ? q.correctAnswer.trim() : '';
      const explanation = typeof q?.explanation === 'string' ? q.explanation.trim() : '';
      const code = typeof q?.code === 'string' && q.code.trim() ? q.code.trim() : null;

      if (
        !questionText ||
        !validSubjects.has(subject) ||
        !chapter ||
        options.length !== 4 ||
        !Number.isInteger(correctOption) ||
        correctOption < 1 ||
        correctOption > 4
      ) {
        res.status(400).json({
          ok: false,
          message: `Invalid question payload at index ${i}.`,
        });
        return;
      }

      rows.push({
        code,
        subject,
        chapter,
        difficulty: validDifficulties.has(difficulty) ? difficulty : 'Medium',
        question_text: questionText,
        options,
        correct_option: correctOption,
        correct_answer: correctAnswer || options[correctOption - 1],
        explanation,
        is_published: typeof q?.isPublished === 'boolean' ? q.isPublished : true,
        created_by: auth.userId,
      });
    }

    const { error } = await auth.adminClient
      .from('neet_questions')
      .upsert(rows, { onConflict: 'code', ignoreDuplicates: false });

    if (error) {
      res.status(503).json({ ok: false, message: error.message });
      return;
    }

    res.json({ ok: true, importedCount: rows.length });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`BreakLoop server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
