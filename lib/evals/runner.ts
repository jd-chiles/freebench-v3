import { formatErrorMessage } from '@/lib/providers/http';
import { getProvidersConfig } from '@/lib/providers/types';
import { endEvalGeneration, initLangfuseTracing, startEvalGeneration } from './langfuse';
import type { ProviderSlug } from '@/lib/supabase/types';
import {
  EVAL_DEADLINE_MESSAGE,
  EVAL_PILLAR_WEIGHTS,
  FB_EVAL_SUITE_VERSION,
  type AnchorPoint,
  type CalibrationReport,
  type EvalMessage,
  type EvalPillar,
  type EvalPrompt,
  type EvalTurnCaller,
  type ModelEvalSummary,
  type PromptRunResult,
} from './types';

function averageRanks(values: readonly number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1]!.v === indexed[i]!.v) {
      j += 1;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) {
      ranks[indexed[k]!.i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

/**
 * Computes Pearson linear correlation coefficient `r` across `(x, y)` pairs.
 */
export function computePearsonR(
  pairs: ReadonlyArray<{ x: number; y: number }>
): number | null {
  if (pairs.length < 2) return null;
  const n = pairs.length;
  const meanX = pairs.reduce((s, p) => s + p.x, 0) / n;
  const meanY = pairs.reduce((s, p) => s + p.y, 0) / n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const p of pairs) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return null;
  return Math.round((num / denom) * 10_000) / 10_000;
}

/**
 * Computes Spearman rank correlation `rho` across `(x, y)` pairs with average-rank tie handling.
 */
export function computeSpearmanRho(
  pairs: ReadonlyArray<{ x: number; y: number }>
): number | null {
  if (pairs.length < 2) return null;
  const rx = averageRanks(pairs.map((p) => p.x));
  const ry = averageRanks(pairs.map((p) => p.y));
  return computePearsonR(rx.map((x, idx) => ({ x, y: ry[idx]! })));
}

/**
 * Summarizes anchor calibration results with Spearman `rho` and Pearson `r` vs. `freebench_score`.
 */
export function buildCalibrationReport(
  anchors: ReadonlyArray<{
    canonicalId: string;
    freebenchScore: number;
    evalSummary: ModelEvalSummary;
  }>
): CalibrationReport {
  const points: AnchorPoint[] = anchors.map((a) => ({
    canonicalId: a.canonicalId,
    freebenchScore: a.freebenchScore,
    evalScore: a.evalSummary.overallScore,
    pillarScores: a.evalSummary.pillarScores,
    passedCount: a.evalSummary.passedCount,
    totalCount: a.evalSummary.totalCount,
  }));

  const pairs = points.map((p) => ({ x: p.freebenchScore, y: p.evalScore }));
  return {
    suiteVersion: anchors[0]?.evalSummary.suiteVersion ?? FB_EVAL_SUITE_VERSION,
    seedTag: anchors[0]?.evalSummary.seedTag ?? '',
    anchorCount: points.length,
    spearmanRho: computeSpearmanRho(pairs),
    pearsonR: computePearsonR(pairs),
    anchors: points,
  };
}

const REASONING_MODEL_REGEX =
  /gemini-|kimi-k3|kimi-k2\.5|kimi-k2-thinking|deepseek-r1|deepseek-v3\.[12]|deepseek-v4|deepseek-reasoner|qwen3|qwen-3|qwq|gpt-oss|glm-5|glm-4\.[567]|glm-z1|minimax-m[12]|magistral|nemotron-(?:super|ultra|.*reasoning)|hunyuan-t1|exaone-deep|step-|cogito|thinking|reasoning|reasoner|(?:^|[/:_-])o[134](?:-|$)/i;

const REASONING_MIN_MAX_TOKENS = 12_288;

/**
 * Returns `true` when the provider model ID is a reasoning/thinking model
 * that emits internal thought tokens within `max_tokens`.
 */
export function isReasoningModelId(modelId: string): boolean {
  return REASONING_MODEL_REGEX.test(modelId);
}

/**
 * Expands `max_tokens` to at least `12,288` for reasoning/thinking models across all
 * providers so internal thought tokens do not starve the final answer.
 */
export function resolveEvalMaxTokens(modelId: string, baseMaxTokens: number): number {
  return isReasoningModelId(modelId)
    ? Math.max(baseMaxTokens, REASONING_MIN_MAX_TOKENS)
    : baseMaxTokens;
}

/**
 * Extracts final answer text from a Gemini `generateContent` JSON payload, excluding
 * internal `thought: true` reasoning parts when non-thought answer parts exist.
 */
export function extractGeminiResponseText(json: unknown): string {
  const data = json as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const answerParts = parts.filter(
    (p) => p.thought !== true && typeof p.text === 'string' && p.text.length > 0
  );
  if (answerParts.length > 0) {
    return answerParts.map((p) => p.text ?? '').join('');
  }
  return '';
}

interface ProviderCompletionCall {
  url: string;
  init: RequestInit;
  extractText: (json: unknown) => string;
}

function buildCompletionRequest(
  target: { provider_slug: ProviderSlug; provider_model_id: string },
  messages: ReadonlyArray<EvalMessage>,
  maxTokens: number,
  env: Record<string, string | undefined>
): ProviderCompletionCall {
  const cfg = getProvidersConfig()[target.provider_slug];
  const apiKey = env[cfg.env_var]?.trim() ?? '';

  if (target.provider_slug === 'google') {
    if (!apiKey) {
      throw new Error('Missing GOOGLE_AI_API_KEY');
    }
    const systemMsg = messages.find((m) => m.role === 'system');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));
    const modelPath = encodeURIComponent(target.provider_model_id);
    const isThinking = isReasoningModelId(target.provider_model_id);
    const effectiveMaxTokens = isThinking
      ? Math.max(resolveEvalMaxTokens(target.provider_model_id, maxTokens), 16_384)
      : maxTokens;
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${modelPath}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(systemMsg ? { systemInstruction: { parts: [{ text: systemMsg.content }] } } : {}),
          contents,
          generationConfig: {
            temperature: 0,
            maxOutputTokens: effectiveMaxTokens,
            ...(isThinking ? { thinkingConfig: { thinkingBudget: 4096 } } : {}),
          },
        }),
      },
      extractText: extractGeminiResponseText,
    };
  }

  if (target.provider_slug === 'cloudflare') {
    const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
    if (!accountId || !apiKey) {
      throw new Error('Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN');
    }
    return {
      url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        accountId
      )}/ai/run/${target.provider_model_id}`,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          temperature: 0,
          max_tokens: resolveEvalMaxTokens(target.provider_model_id, maxTokens),
        }),
      },
      extractText: (json) => {
        const data = json as {
          result?: {
            response?: string;
            choices?: Array<{ message?: { content?: string | null } }>;
          };
        };
        return data.result?.response ?? data.result?.choices?.[0]?.message?.content ?? '';
      },
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (
    target.provider_slug === 'pollinations' ||
    target.provider_slug === 'kilo' ||
    target.provider_slug === 'ovhcloud'
  ) {
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
  } else {
    if (!apiKey) {
      throw new Error(`Missing ${cfg.env_var}`);
    }
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (target.provider_slug === 'openrouter') {
    headers['HTTP-Referer'] = 'https://freebench.org';
    headers['X-Title'] = 'FreeBench';
  }

  return {
    url: `${cfg.api_base_url.replace(/\/$/, '')}/chat/completions`,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: target.provider_model_id,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        temperature: 0,
        max_tokens: resolveEvalMaxTokens(target.provider_model_id, maxTokens),
      }),
    },
    extractText: (json) => {
      const data = json as {
        choices?: Array<{
          message?: {
            content?: string | Array<{ type?: string; text?: string }> | null;
          };
        }>;
      };
      const msg = data.choices?.[0]?.message;
      const content = msg?.content;
      if (typeof content === 'string' && content.trim().length > 0) return content;
      if (Array.isArray(content)) {
        const joined = content
          .filter((part) => part.type !== 'thinking' && part.type !== 'reasoning')
          .map((part) => part.text ?? '')
          .join('');
        if (joined.trim().length > 0) return joined;
      }
      return '';
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class EvalDeadlineError extends Error {
  constructor() {
    super(EVAL_DEADLINE_MESSAGE);
  }
}

function remainingEvalMs(deadlineAt?: number): number {
  return deadlineAt === undefined ? Infinity : Math.max(0, deadlineAt - Date.now());
}

/**
 * Computes wait duration before retrying an HTTP 429/503 response, preferring
 * `Retry-After` or `"try again in"` hints and falling back to exponential backoff.
 */
export function parseRetryAfterMs(
  headers: Headers,
  bodyText: string = '',
  attempt: number = 0
): number {
  const raw = headers.get('retry-after');
  if (raw) {
    const secs = Number(raw);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(45_000, Math.max(1000, Math.round(secs * 1000) + 250));
    }
  }
  const bodyMatch = bodyText.match(/try again in\s+(\d+(?:\.\d+)?)\s*(ms|s)\b/i);
  if (bodyMatch?.[1] && bodyMatch?.[2]) {
    const val = Number(bodyMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      const ms = bodyMatch[2].toLowerCase() === 'ms' ? Math.round(val) : Math.round(val * 1000);
      return Math.min(45_000, Math.max(1000, ms + 300));
    }
  }
  return Math.min(45_000, 3_000 * 2 ** Math.max(0, attempt));
}

/**
 * Invokes a free-tier LLM endpoint with a multi-turn message list at `temperature: 0`
 * and Retry-After backoff on HTTP 429/503.
 */
export async function callModelMessages(
  target: { provider_slug: ProviderSlug; provider_model_id: string },
  messages: ReadonlyArray<EvalMessage>,
  maxTokens: number,
  env: Record<string, string | undefined> = process.env,
  timeoutMs: number = 120_000,
  traceMetadata: Record<string, string | number> = {},
  deadlineAt?: number,
): Promise<{ text: string; latencyMs: number }> {
  const req = buildCompletionRequest(target, messages, maxTokens, env);
  initLangfuseTracing(env);
  const generation = startEvalGeneration({
    model: target.provider_model_id,
    messages,
    metadata: { providerSlug: target.provider_slug, ...traceMetadata },
  });

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, remainingEvalMs(deadlineAt)));
    const startedAt = Date.now();

    try {
      if (remainingEvalMs(deadlineAt) === 0) throw new EvalDeadlineError();
      const res = await fetch(req.url, { ...req.init, signal: controller.signal });
      const latencyMs = Date.now() - startedAt;

      if ((res.status === 429 || res.status === 503) && attempt < 4) {
        const bodyText = await res.text().catch(() => '');
        const waitMs = parseRetryAfterMs(res.headers, bodyText, attempt);
        await sleep(Math.min(waitMs, remainingEvalMs(deadlineAt)));
        continue;
      }

      if (!res.ok) {
        const snippet = (await res.text().catch(() => '')).slice(0, 160).replace(/\s+/g, ' ').trim();
        throw new Error(`HTTP ${res.status} ${res.statusText}${snippet ? `: ${snippet}` : ''}`);
      }

      const json = (await res.json()) as unknown;
      if (remainingEvalMs(deadlineAt) === 0) throw new EvalDeadlineError();
      const text = req.extractText(json);
      const data = json as {
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      endEvalGeneration(generation, {
        output: text,
        inputTokens: data.usage?.prompt_tokens ?? data.usageMetadata?.promptTokenCount,
        outputTokens: data.usage?.completion_tokens ?? data.usageMetadata?.candidatesTokenCount,
      });
      return { text, latencyMs };
    } catch (error) {
      const failure = remainingEvalMs(deadlineAt) === 0 ? new EvalDeadlineError() : error;
      const message = failure instanceof Error ? failure.message : '';
      const status = message.match(/\bHTTP\s+(\d{3})\b/i)?.[1];
      endEvalGeneration(generation, {
        error: status ? `Provider request failed (HTTP ${status})` : 'Provider request failed',
      });
      throw failure;
    } finally {
      clearTimeout(timer);
    }
  }

  endEvalGeneration(generation, { error: 'Provider request retries exhausted' });
  throw new Error('Exhausted eval request retries');
}

/**
 * Invokes a free-tier LLM endpoint at `temperature: 0` with Retry-After backoff on HTTP 429/503.
 */
export async function callModelForEval(
  target: { provider_slug: ProviderSlug; provider_model_id: string },
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
  env: Record<string, string | undefined> = process.env,
  timeoutMs: number = 120_000,
  traceMetadata: Record<string, string | number> = {},
  deadlineAt?: number,
): Promise<{ text: string; latencyMs: number }> {
  return callModelMessages(
    target,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    maxTokens,
    env,
    timeoutMs,
    traceMetadata,
    deadlineAt,
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Runs the full 20-prompt FB-Eval v2 suite on a single model endpoint and returns
 * weighted pillar and overall `0-100` scores.
 */
export async function evaluateModel(
  target: {
    canonical_id: string;
    provider_slug: ProviderSlug;
    provider_model_id: string;
  },
  suite: ReadonlyArray<EvalPrompt>,
  options: {
    seedTag: string;
    delayMs?: number;
    env?: Record<string, string | undefined>;
    timeoutMs?: number;
    maxDurationMs?: number;
  }
): Promise<ModelEvalSummary> {
  const baseDelay = options.delayMs ?? 400;
  const providerMinDelay =
    options.delayMs === 0
      ? 0
      : target.provider_slug === 'mistral'
        ? 3000
        : target.provider_slug === 'groq' || target.provider_slug === 'openrouter'
          ? 2500
          : target.provider_slug === 'google' || target.provider_slug === 'nvidia'
            ? 2000
            : 0;
  const delayMs = Math.max(baseDelay, providerMinDelay);
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const evalStartedAt = Date.now();
  const maxDurationMs = options.maxDurationMs;
  const deadlineAt = maxDurationMs && maxDurationMs > 0 ? evalStartedAt + maxDurationMs : undefined;
  const promptResults: PromptRunResult[] = [];
  const latencies: number[] = [];
  let consecutiveErrors = 0;
  let providerErrorCount = 0;
  let firstProviderError: string | undefined;
  let aborted = false;
  let abortReason: string | undefined;

  for (let i = 0; i < suite.length; i += 1) {
    if (i > 0 && delayMs > 0 && remainingEvalMs(deadlineAt) > 0) {
      await sleep(Math.min(delayMs, remainingEvalMs(deadlineAt)));
    }
    if (remainingEvalMs(deadlineAt) === 0) {
      const remainingPrompt = suite[i]!;
      promptResults.push({
        promptId: remainingPrompt.id,
        pillar: remainingPrompt.pillar,
        passed: false,
        score: 0,
        latencyMs: 0,
        detail: 'Provider request failed',
        error: EVAL_DEADLINE_MESSAGE,
      });
      aborted = true;
      abortReason = EVAL_DEADLINE_MESSAGE;
      break;
    }
    const prompt = suite[i]!;

    try {
      let graded;
      let latencyMs: number;
      if (prompt.runMultiTurn) {
        let turnIndex = 0;
        const callTurn: EvalTurnCaller = async (messages, maxTokens) => {
          if (turnIndex > 0 && delayMs > 0 && remainingEvalMs(deadlineAt) > 0) {
            await sleep(Math.min(delayMs, remainingEvalMs(deadlineAt)));
          }
          const currentTurn = turnIndex + 1;
          turnIndex += 1;
          return callModelMessages(target, messages, maxTokens, env, timeoutMs, {
            canonicalId: target.canonical_id,
            suiteVersion: FB_EVAL_SUITE_VERSION,
            seedTag: options.seedTag,
            promptId: prompt.id,
            pillar: prompt.pillar,
            turn: currentTurn,
          }, deadlineAt);
        };
        const multiRes = await prompt.runMultiTurn(callTurn);
        graded = multiRes.grade;
        latencyMs = multiRes.totalLatencyMs;
      } else {
        const res = await callModelForEval(
          target,
          prompt.systemPrompt,
          prompt.userPrompt,
          prompt.maxTokens,
          env,
          timeoutMs,
          {
            canonicalId: target.canonical_id,
            suiteVersion: FB_EVAL_SUITE_VERSION,
            seedTag: options.seedTag,
            promptId: prompt.id,
            pillar: prompt.pillar,
          },
          deadlineAt,
        );
        latencyMs = res.latencyMs;
        graded = await prompt.grade(res.text);
      }
      consecutiveErrors = 0;
      latencies.push(latencyMs);
      promptResults.push({
        promptId: prompt.id,
        pillar: prompt.pillar,
        passed: graded.passed,
        score: graded.score,
        latencyMs,
        detail: graded.detail,
      });
    } catch (error) {
      const errMsg = formatErrorMessage(error);
      const isModelToolUseError =
        /\bHTTP\s+400\b/i.test(errMsg) && /tool_use_failed/i.test(errMsg);
      if (isModelToolUseError) {
        promptResults.push({
          promptId: prompt.id,
          pillar: prompt.pillar,
          passed: false,
          score: 0,
          latencyMs: 0,
          detail: 'Model invoked native tool call instead of JSON',
          error: errMsg,
        });
        continue;
      }

      consecutiveErrors += 1;
      providerErrorCount += 1;
      if (!firstProviderError) firstProviderError = errMsg;
      promptResults.push({
        promptId: prompt.id,
        pillar: prompt.pillar,
        passed: false,
        score: 0,
        latencyMs: 0,
        detail: 'Provider request failed',
        error: errMsg,
      });

      const isFatalHttp = /\bHTTP\s+(401|402|403|404)\b/i.test(errMsg);
      if (error instanceof EvalDeadlineError || isFatalHttp || consecutiveErrors >= 2) {
        aborted = true;
        abortReason = errMsg;
        break;
      }
    }
  }

  if (!aborted && providerErrorCount > 0) {
    aborted = true;
    abortReason = firstProviderError ?? `${providerErrorCount} intermittent provider failure(s)`;
  }

  const pillars: EvalPillar[] = ['coding', 'tools', 'if', 'reasoning'];
  const pillarScores = {} as Record<EvalPillar, number>;
  for (const pillar of pillars) {
    const items = promptResults.filter((r) => r.pillar === pillar);
    const mean = items.length > 0 ? items.reduce((s, r) => s + r.score, 0) / items.length : 0;
    pillarScores[pillar] = round2(mean * 100);
  }

  const overallScore = round2(
    pillars.reduce((acc, p) => acc + pillarScores[p] * EVAL_PILLAR_WEIGHTS[p], 0)
  );
  const passedCount = promptResults.filter((r) => r.passed).length;
  const avgLatencyMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length)
      : null;

  return {
    canonicalId: target.canonical_id,
    providerSlug: target.provider_slug,
    providerModelId: target.provider_model_id,
    suiteVersion: FB_EVAL_SUITE_VERSION,
    seedTag: options.seedTag,
    overallScore,
    pillarScores,
    passedCount,
    totalCount: suite.length,
    avgLatencyMs,
    promptResults,
    evaluatedAt: new Date().toISOString(),
    aborted,
    abortReason,
  };
}
