import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AiPlannerActionType } from '../src/types/planner.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_TIMEOUT_MS = 20_000;

const PROHIBITED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export interface GeminiRuntimeConfig {
  apiKey: string;
  model: string;
  configured: boolean;
}

export function resolveGeminiConfig(): GeminiRuntimeConfig {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const rawModel = (process.env.GEMINI_MODEL ?? '').trim();
  const safeModel =
    rawModel && !PROHIBITED_MODELS.has(rawModel.toLowerCase())
      ? rawModel
      : DEFAULT_GEMINI_MODEL;

  return {
    apiKey,
    model: safeModel,
    configured: apiKey.length > 0,
  };
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface PlannerPromptSpec {
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
}

export function buildPlannerPromptSpec(
  actionType: AiPlannerActionType,
  compactContext: Record<string, unknown>
): PlannerPromptSpec {
  const compactJson = JSON.stringify(compactContext);

  if (actionType === 'monthly_plan') {
    return {
      systemInstruction:
        'You are a NEET academic study planner. Use ONLY the provided student summary (target exam date, daily study hours, coaching schedule, syllabus completion %, weak subjects, difficult chapters, lecture backlog, MCQ/revision goals, and mock test preference). Never invent completed progress. Divide the month into 4 realistic weeklyFocusSummary milestones, pick recommendedChapterIds strictly from the provided candidates list respecting dailyHours, and give a brief summary plus 3 actionable bullets.',
      prompt: `Create a realistic monthly NEET study roadmap from this summarized profile: ${compactJson}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          weeklyFocusSummary: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendedChapterIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          summary: { type: Type.STRING },
          bullets: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['weeklyFocusSummary', 'recommendedChapterIds', 'summary', 'bullets'],
      },
    };
  }

  if (actionType === 'weekly_plan') {
    return {
      systemInstruction:
        'You are a NEET weekly study scheduler. Use ONLY the provided student summary (daily study hours, coaching timing, wake/sleep schedule, session length, weak subjects, backlog, due revisions, monthly chapters, previous week actual hours, MCQ/revision targets, mock preference). Never exceed daily study hours or invent progress. Return 7 to 12 realistic tasks distributed across dayOffset 0..6 (Mon..Sun), balancing NCERT/chapters, DPPs/PYQs, spaced revisions, backlog recovery, and Sunday mock analysis.',
      prompt: `Generate a realistic 7-day NEET weekly plan from this summary: ${compactJson}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          bullets: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          tasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                subject: { type: Type.STRING },
                category: { type: Type.STRING },
                dayOffset: { type: Type.INTEGER },
                durationMinutes: { type: Type.INTEGER },
                priority: { type: Type.STRING },
              },
              required: [
                'title',
                'subject',
                'category',
                'dayOffset',
                'durationMinutes',
                'priority',
              ],
            },
          },
        },
        required: ['summary', 'bullets', 'tasks'],
      },
    };
  }

  if (actionType === 'backlog_revision_strategy') {
    return {
      systemInstruction:
        'You are a NEET backlog & spaced-revision strategist. Using ONLY the provided pending backlog items, spaced revision queue, coaching timing, daily study hours, and weak subjects/chapters, return a concise title, realistic diagnosis summary, and 3-4 concrete action bullets that clear backlog and protect revision without daily overload.',
      prompt: `Analyze this student's NEET backlog and revision state: ${compactJson}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          bullets: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['title', 'summary', 'bullets'],
      },
    };
  }

  if (actionType === 'progress_insights') {
    return {
      systemInstruction:
        'You are a NEET preparation performance analyst. Using ONLY the summarized metrics provided (planned vs actual study hours, monthly completion %, backlog clearance %, revision consistency %, subject breakdown, exam countdown, daily goals), do not invent numbers. Return a concise title, analytical summary, and 3 practical improvement bullets focused on weak subjects and realistic goal pacing.',
      prompt: `Provide personalized NEET progress insights from these summarized metrics: ${compactJson}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          bullets: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['title', 'summary', 'bullets'],
      },
    };
  }

  // smart_replan
  return {
    systemInstruction:
      'You are a NEET schedule optimizer. Given incomplete tasks (each with id, subject, category, priority, date, durationMinutes) and remaining daily study hours, redistribute incomplete tasks across realistic days (dayOffset 0..6 relative to weekStart, preferring todayOffset..6 and respecting dailyHours). Protect high-priority weak subjects, revisions, and practice. Return summary, reason, 3 bullets, and reassignments [{taskId, dayOffset}] referencing ONLY provided task IDs.',
    prompt: `Replan these incomplete NEET tasks realistically within available study hours: ${compactJson}`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        reason: { type: Type.STRING },
        bullets: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        reassignments: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              taskId: { type: Type.STRING },
              dayOffset: { type: Type.INTEGER },
            },
            required: ['taskId', 'dayOffset'],
          },
        },
      },
      required: ['summary', 'reason', 'bullets', 'reassignments'],
    },
  };
}

export function validatePlannerAiPayload(
  actionType: AiPlannerActionType,
  rawData: unknown,
  compactContext: Record<string, unknown>
): { valid: true; data: Record<string, unknown> } | { valid: false; reason: string } {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return { valid: false, reason: 'AI response was not a JSON object.' };
  }

  const obj = rawData as Record<string, unknown>;
  const isNonEmptyStr = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
  const isStringArray = (v: unknown, minLen = 1) =>
    Array.isArray(v) && v.filter(isNonEmptyStr).length >= minLen;

  if (actionType === 'monthly_plan') {
    if (!isStringArray(obj.weeklyFocusSummary, 2) || !isNonEmptyStr(obj.summary)) {
      return { valid: false, reason: 'Monthly plan response was missing weekly milestones or summary.' };
    }
    const candidateList = Array.isArray(compactContext.candidates)
      ? (compactContext.candidates as Array<{ id?: string }>)
          .map((c) => c.id)
          .filter((id): id is string => typeof id === 'string')
      : [];
    const rawIds = Array.isArray(obj.recommendedChapterIds)
      ? obj.recommendedChapterIds.filter((id): id is string => typeof id === 'string')
      : [];
    const filteredIds =
      candidateList.length > 0
        ? rawIds.filter((id) => candidateList.includes(id))
        : rawIds;

    return {
      valid: true,
      data: {
        weeklyFocusSummary: (obj.weeklyFocusSummary as string[])
          .filter(isNonEmptyStr)
          .slice(0, 4),
        recommendedChapterIds: filteredIds,
        summary: String(obj.summary).trim(),
        bullets: Array.isArray(obj.bullets)
          ? (obj.bullets as unknown[]).filter(isNonEmptyStr).slice(0, 4)
          : [],
      },
    };
  }

  if (actionType === 'weekly_plan') {
    if (!Array.isArray(obj.tasks) || obj.tasks.length === 0 || !isNonEmptyStr(obj.summary)) {
      return { valid: false, reason: 'Weekly plan response did not include any study tasks.' };
    }
    const validTasks = (obj.tasks as Array<Record<string, unknown>>)
      .filter((t) => t && typeof t === 'object' && isNonEmptyStr(t.title))
      .slice(0, 14)
      .map((t) => ({
        title: String(t.title).trim().slice(0, 110),
        subject: isNonEmptyStr(t.subject) ? String(t.subject).trim() : 'Physics',
        category: isNonEmptyStr(t.category) ? String(t.category).trim() : 'chapter',
        dayOffset: Math.max(0, Math.min(6, Math.round(Number(t.dayOffset) || 0))),
        durationMinutes: Math.max(
          15,
          Math.min(240, Math.round(Number(t.durationMinutes) || 50))
        ),
        priority: isNonEmptyStr(t.priority) ? String(t.priority).trim() : 'medium',
      }));

    if (validTasks.length === 0) {
      return { valid: false, reason: 'Weekly plan tasks could not be validated.' };
    }

    return {
      valid: true,
      data: {
        summary: String(obj.summary).trim(),
        bullets: Array.isArray(obj.bullets)
          ? (obj.bullets as unknown[]).filter(isNonEmptyStr).slice(0, 4)
          : [],
        tasks: validTasks,
      },
    };
  }

  if (actionType === 'backlog_revision_strategy' || actionType === 'progress_insights') {
    if (!isNonEmptyStr(obj.summary) || !isStringArray(obj.bullets, 1)) {
      return {
        valid: false,
        reason: 'AI advisory response was incomplete (missing summary or action steps).',
      };
    }
    return {
      valid: true,
      data: {
        title: isNonEmptyStr(obj.title) ? String(obj.title).trim() : undefined,
        summary: String(obj.summary).trim(),
        bullets: (obj.bullets as string[]).filter(isNonEmptyStr).slice(0, 4),
      },
    };
  }

  // smart_replan
  if (!isNonEmptyStr(obj.summary) || !isNonEmptyStr(obj.reason)) {
    return { valid: false, reason: 'Smart Replan response was missing summary or rationale.' };
  }
  const incompleteIds = new Set(
    Array.isArray(compactContext.incomplete)
      ? (compactContext.incomplete as Array<{ id?: string }>)
          .map((t) => t.id)
          .filter((id): id is string => typeof id === 'string')
      : []
  );
  const rawReassigns = Array.isArray(obj.reassignments)
    ? (obj.reassignments as Array<Record<string, unknown>>)
    : [];
  const validReassigns = rawReassigns
    .filter(
      (r) =>
        r &&
        typeof r === 'object' &&
        typeof r.taskId === 'string' &&
        (incompleteIds.size === 0 || incompleteIds.has(r.taskId))
    )
    .map((r) => ({
      taskId: String(r.taskId),
      dayOffset: Math.max(0, Math.min(7, Math.round(Number(r.dayOffset) || 0))),
    }));

  return {
    valid: true,
    data: {
      summary: String(obj.summary).trim(),
      reason: String(obj.reason).trim(),
      bullets: Array.isArray(obj.bullets)
        ? (obj.bullets as unknown[]).filter(isNonEmptyStr).slice(0, 4)
        : [],
      reassignments: validReassigns,
    },
  };
}

function getThinkingConfig(model: string) {
  if (model.includes('3.5-flash-lite')) {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  if (model.includes('gemini-4-') || model.includes('gemini-3')) {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  return undefined;
}

export interface GeminiInvokeSuccess {
  ok: true;
  data: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface GeminiInvokeFailure {
  ok: false;
  status: number;
  errorCode:
    | 'API_KEY_ERROR'
    | 'RATE_LIMITED'
    | 'MODEL_NOT_FOUND'
    | 'UPSTREAM_TIMEOUT'
    | 'INVALID_AI_RESPONSE'
    | 'UPSTREAM_ERROR';
  message: string;
}

function classifyGeminiError(err: unknown): GeminiInvokeFailure {
  const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown upstream error');
  const lower = rawMsg.toLowerCase();

  if (lower.includes('timeout')) {
    return {
      ok: false,
      status: 504,
      errorCode: 'UPSTREAM_TIMEOUT',
      message: 'Gemini request timed out. Please retry in a moment.',
    };
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      ok: false,
      status: 403,
      errorCode: 'API_KEY_ERROR',
      message:
        'Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      ok: false,
      status: 404,
      errorCode: 'MODEL_NOT_FOUND',
      message:
        'Configured Gemini model was not found. Check GEMINI_MODEL configuration.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      ok: false,
      status: 429,
      errorCode: 'RATE_LIMITED',
      message:
        'Gemini API rate limit or quota reached temporarily. Please wait briefly and retry.',
    };
  }

  return {
    ok: false,
    status: 502,
    errorCode: 'UPSTREAM_ERROR',
    message: 'Unable to reach Gemini API right now. Please try again shortly.',
  };
}

function shouldRetryError(failure: GeminiInvokeFailure): boolean {
  return (
    failure.errorCode === 'UPSTREAM_TIMEOUT' ||
    failure.errorCode === 'UPSTREAM_ERROR' ||
    failure.errorCode === 'RATE_LIMITED'
  );
}

async function generateWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Gemini API timeout exceeded')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function invokePlannerGemini(params: {
  apiKey: string;
  model: string;
  actionType: AiPlannerActionType;
  compactContext: Record<string, unknown>;
}): Promise<GeminiInvokeSuccess | GeminiInvokeFailure> {
  const ai = createGeminiClient(params.apiKey);
  const { systemInstruction, prompt, responseSchema } = buildPlannerPromptSpec(
    params.actionType,
    params.compactContext
  );
  const thinkingConfig = getThinkingConfig(params.model);

  const maxAttempts = 2;
  let lastFailure: GeminiInvokeFailure | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await generateWithTimeout(
        ai.models.generateContent({
          model: params.model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        }),
        GEMINI_TIMEOUT_MS
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        lastFailure = {
          ok: false,
          status: 502,
          errorCode: 'INVALID_AI_RESPONSE',
          message: 'Gemini returned an empty response. Please retry.',
        };
      } else {
        let parsed: unknown;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          return {
            ok: false,
            status: 502,
            errorCode: 'INVALID_AI_RESPONSE',
            message: 'Gemini returned malformed JSON. Please retry.',
          };
        }

        const validation = validatePlannerAiPayload(
          params.actionType,
          parsed,
          params.compactContext
        );
        if (!validation.valid) {
          return {
            ok: false,
            status: 502,
            errorCode: 'INVALID_AI_RESPONSE',
            message: validation.reason,
          };
        }

        const meta = response.usageMetadata;
        const inputTokens = meta?.promptTokenCount ?? Math.ceil(prompt.length / 4);
        const outputTokens =
          (meta?.candidatesTokenCount ?? Math.ceil(rawText.length / 4)) +
          (meta?.thoughtsTokenCount ?? 0);

        return {
          ok: true,
          data: validation.data,
          inputTokens,
          outputTokens,
          model: params.model,
        };
      }
    } catch (err: unknown) {
      lastFailure = classifyGeminiError(err);
    }

    if (attempt < maxAttempts && lastFailure && shouldRetryError(lastFailure)) {
      await new Promise((resolve) => setTimeout(resolve, 650 * attempt));
      continue;
    }
    break;
  }

  return (
    lastFailure ?? {
      ok: false,
      status: 502,
      errorCode: 'UPSTREAM_ERROR',
      message: 'Gemini request did not complete.',
    }
  );
}
