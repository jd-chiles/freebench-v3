import { once } from 'node:events';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import {
  anthropicToOpenAiRequest,
  openAiToAnthropicResponse,
  pipeOpenAiStreamAsAnthropicSse,
} from '@/lib/proxy/anthropic';
import {
  buildGen2CascadePlan,
  buildProxyRouteChain,
  CooldownTracker,
  VIRTUAL_MODEL_TASKS,
  type ProxyRouteCandidate,
} from '@/lib/proxy/cooldown';
import { renderProxyDashboardHtml } from '@/lib/proxy/dashboard';
import {
  createDebouncedReliabilitySaver,
  loadReliabilitySnapshot,
} from '@/lib/proxy/persistence';
import { KeyPoolAndQuotaTracker, parseResetDurationMs } from '@/lib/proxy/quota';
import { buildUpstreamChatRequest, getProviderApiKeys } from '@/lib/proxy/upstream';
import type {
  CascadePlan,
  CascadeStrategy,
  ReliabilityPolicy,
  ScoredCandidate,
} from '@/lib/router';
import type { LeaderboardModel, ProviderSlug } from '@/lib/supabase/types';
import { APP_VERSION } from '@/lib/version';
import { checkAgentResponse } from './agent-response';

export interface ProxyServerOptions {
  models: LeaderboardModel[];
  catalogSource: string;
  configuredProviders: ProviderSlug[];
  defaultTask?: string;
  defaultStrategy?: CascadeStrategy;
  reliabilityPolicy?: Partial<ReliabilityPolicy>;
  reliabilityStatePath?: string | null;
  alwaysFreeOnly?: boolean;
  zeroTrainingOnly?: boolean;
  toolsOnly?: boolean;
  minContext?: number;
  host?: string;
  port?: number;
  maxFailovers?: number;
  maxTotalRequestMs?: number;
  requestTimeoutMs?: number;
  refreshIntervalMs?: number;
  report429?: boolean;
  report429Url?: string;
  reportHealth?: boolean;
  reportHealthUrl?: string;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  now?: () => number;
  onLog?: (line: string) => void;
  refreshCatalog?: () => Promise<{ models: LeaderboardModel[]; source: string } | null>;
}

export interface ProxyRequestEvent {
  timestamp: string;
  protocol: 'openai' | 'anthropic';
  requestedModel: string;
  detectedTask: string;
  complexity: string;
  strategy: string;
  provider: string | null;
  model: string | null;
  score: number | null;
  prunedCount: number;
  status: number;
  failovers: number;
  latencyMs: number;
  errorSummary?: string;
}

export interface ProxyServerStats {
  routerVersion: 2;
  totalRequests: number;
  succeededRequests: number;
  failedRequests: number;
  failovers: number;
  hedgedWins: number;
  verifyCascades: number;
  totalPrunedCandidates: number;
  promptTokens: number;
  completionTokens: number;
  estimatedSavedUsd: number;
  taskDistribution: Record<string, number>;
  recentEvents: ProxyRequestEvent[];
  startedAt: string;
}

export interface FreeBenchProxyInstance {
  server: http.Server;
  start: () => Promise<{ host: string; port: number; baseUrl: string }>;
  stop: () => Promise<void>;
  getStats: () => ProxyServerStats;
  getRoutes: (requestedModel?: string) => ProxyRouteCandidate[];
}

const MAX_BODY_BYTES = 10 * 1024 * 1024;
const MAX_RECENT_EVENTS = 25;
const REPORT_429_DEDUP_MS = 60_000;
const DEFAULT_REPORT_429_URL = 'https://www.freebench.org/api/v1/report-429';
const DEFAULT_REPORT_HEALTH_URL = 'https://www.freebench.org/api/v1/report-health';
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, x-api-key, anthropic-version, x-freebench-strategy, x-stainless-os, x-stainless-lang, x-stainless-package-version, x-stainless-runtime, x-stainless-runtime-version, x-stainless-arch',
  'Access-Control-Expose-Headers':
    'X-FreeBench-Router-Version, X-FreeBench-Detected-Task, X-FreeBench-Complexity, X-FreeBench-Cascade-Strategy, X-FreeBench-Score, X-FreeBench-Pruned-Count, X-FreeBench-Provider, X-FreeBench-Model, X-FreeBench-Canonical-Id, X-FreeBench-Failovers',
};

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  extraHeaders: Record<string, string> = {}
): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...CORS_HEADERS,
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('Request payload exceeds 10MB limit');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    throw new Error('Empty JSON request body');
  }
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

function parseHeaderStrategy(req: IncomingMessage): CascadeStrategy | undefined {
  const raw = req.headers['x-freebench-strategy'];
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val) return undefined;
  const trimmed = val.trim();
  if (
    trimmed === 'adaptive' ||
    trimmed === 'speed-quota-saver' ||
    trimmed === 'diverse-failover' ||
    trimmed === 'frontier-escalation' ||
    trimmed === 'hedged-fast' ||
    trimmed === 'verify-cascade'
  ) {
    return trimmed;
  }
  return undefined;
}

interface UpstreamAttemptSuccess {
  ok: true;
  candidate: ScoredCandidate;
  response: Response;
  ttftMs: number;
  hopIndex: number;
}

interface UpstreamAttemptError {
  ok: false;
  provider: string;
  model: string;
  status: number;
  detail: string;
  budgetExhausted?: true;
}

interface RequestAttemptBudget {
  remaining: number;
  deadlineAt: number;
}

/**
 * Creates the FreeBench Gen 2 Dynamic Auto Router Proxy Server:
 *  - Zero-latency prompt & capability analysis on every request
 *  - Hard dead-model pruning (<1% working models are quarantined and never called)
 *  - Multi-factor real-time scoring (quality, reliability, speed, quota headroom, context fit)
 *  - Rebuilt provider- and family-diverse cascades (adaptive, hedged-fast, verify-cascade)
 */
export function createFreeBenchProxyServer(
  options: ProxyServerOptions
): FreeBenchProxyInstance {
  let activeModels = options.models;
  let catalogSource = options.catalogSource;
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4141;
  const defaultTask = options.defaultTask ?? 'agentic-coding';
  // Keep a broad candidate pool so diversity is not lost to the attempt cap.
  const maxFailovers = Math.min(
    32,
    Math.max(1, options.maxFailovers ?? Math.max(6, options.configuredProviders.length))
  );
  const maxRequestTimeoutMs = Math.max(2_000, options.requestTimeoutMs ?? 45_000);
  const maxTotalRequestMs = Math.max(2_000, options.maxTotalRequestMs ?? 120_000);
  const refreshIntervalMs = options.refreshIntervalMs ?? 15 * 60_000;
  const env = options.env ?? process.env;
  const fetchFn = options.fetchFn ?? fetch;
  const nowFn = options.now ?? Date.now;
  const cooldowns = new CooldownTracker(nowFn, options.reliabilityPolicy);
  const quotaTracker = new KeyPoolAndQuotaTracker(nowFn);
  const reliabilitySaver = options.reliabilityStatePath
    ? createDebouncedReliabilitySaver(options.reliabilityStatePath, () =>
        cooldowns.engine.exportState()
      )
    : null;
  if (options.reliabilityStatePath) {
    const hydrated = loadReliabilitySnapshot(options.reliabilityStatePath);
    if (hydrated) {
      const count = cooldowns.engine.importState(hydrated);
      if (count > 0) {
        options.onLog?.(
          `[gen2:state] restored ${count} endpoint reliability record(s) from ${options.reliabilityStatePath}`
        );
      }
    }
  }

  const stats: ProxyServerStats = {
    routerVersion: 2,
    totalRequests: 0,
    succeededRequests: 0,
    failedRequests: 0,
    failovers: 0,
    hedgedWins: 0,
    verifyCascades: 0,
    totalPrunedCandidates: 0,
    promptTokens: 0,
    completionTokens: 0,
    estimatedSavedUsd: 0,
    taskDistribution: {},
    recentEvents: [],
    startedAt: new Date(nowFn()).toISOString(),
  };

  const lastReported429 = new Map<string, number>();
  const report429Url = options.report429Url ?? DEFAULT_REPORT_429_URL;
  const reportHealthUrl = options.reportHealthUrl ?? DEFAULT_REPORT_HEALTH_URL;
  const lastReportedHealth = new Map<string, number>();
  const pendingHealthReports: Array<{
    provider_slug: ProviderSlug;
    provider_model_id: string;
    ok: boolean;
    ttft_ms: number | null;
    http_status: number | null;
  }> = [];
  let healthFlushTimer: NodeJS.Timeout | null = null;
  let refreshTimer: NodeJS.Timeout | null = null;

  function recordUsage(promptTokens: number, completionTokens: number): void {
    const safePrompt = Number.isFinite(promptTokens) && promptTokens > 0 ? promptTokens : 0;
    const safeCompletion =
      Number.isFinite(completionTokens) && completionTokens > 0 ? completionTokens : 0;
    stats.promptTokens += safePrompt;
    stats.completionTokens += safeCompletion;
    stats.estimatedSavedUsd +=
      (safePrompt / 1_000_000) * 2.5 + (safeCompletion / 1_000_000) * 10.0;
  }

  function recordEvent(event: ProxyRequestEvent): void {
    stats.recentEvents.unshift(event);
    if (stats.recentEvents.length > MAX_RECENT_EVENTS) {
      stats.recentEvents.length = MAX_RECENT_EVENTS;
    }
  }

  function maybeReport429(providerSlug: ProviderSlug, modelId: string): void {
    if (!options.report429) return;
    const key = `${providerSlug}:${modelId}`;
    const currentMs = nowFn();
    const lastMs = lastReported429.get(key);
    if (lastMs !== undefined && currentMs - lastMs < REPORT_429_DEDUP_MS) return;
    lastReported429.set(key, currentMs);
    if (lastReported429.size > 200) {
      for (const [k, ts] of lastReported429.entries()) {
        if (currentMs - ts >= REPORT_429_DEDUP_MS) lastReported429.delete(k);
      }
    }
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(5_000)
        : undefined;
    void fetchFn(report429Url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        provider_slug: providerSlug,
        provider_model_id: modelId,
      }),
    }).then(response => {
      if (!response.ok) lastReported429.delete(key);
    }).catch(() => lastReported429.delete(key));
  }

  async function flushHealthReports(): Promise<void> {
    if (healthFlushTimer) {
      clearTimeout(healthFlushTimer);
      healthFlushTimer = null;
    }
    if (!options.reportHealth || pendingHealthReports.length === 0) return;
    const batch = pendingHealthReports.splice(0, 20);
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(5_000)
        : undefined;
    const response = await fetchFn(reportHealthUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ reports: batch }),
    }).catch(() => null);
    if (!response?.ok) {
      for (const item of batch) lastReportedHealth.delete(`${item.provider_slug}:${item.provider_model_id}`);
    }
  }

  function enqueueHealthReport(
    providerSlug: ProviderSlug,
    modelId: string,
    ok: boolean,
    ttftMs: number | null,
    httpStatus: number | null
  ): void {
    if (!options.reportHealth) return;
    const key = `${providerSlug}:${modelId}`;
    const currentMs = nowFn();
    const lastMs = lastReportedHealth.get(key);
    if (lastMs !== undefined && currentMs - lastMs < REPORT_429_DEDUP_MS) return;
    lastReportedHealth.set(key, currentMs);
    if (lastReportedHealth.size > 200) {
      for (const [k, ts] of lastReportedHealth.entries()) {
        if (currentMs - ts >= REPORT_429_DEDUP_MS) lastReportedHealth.delete(k);
      }
    }
    pendingHealthReports.push({
      provider_slug: providerSlug,
      provider_model_id: modelId,
      ok,
      ttft_ms: ttftMs !== null && Number.isFinite(ttftMs) ? Math.max(1, Math.round(ttftMs)) : null,
      http_status: httpStatus,
    });
    if (pendingHealthReports.length >= 10) {
      void flushHealthReports();
    } else if (!healthFlushTimer) {
      healthFlushTimer = setTimeout(() => {
        void flushHealthReports();
      }, 30_000);
      healthFlushTimer.unref?.();
    }
  }

  function getRoutes(requestedModel?: string): ProxyRouteCandidate[] {
    return buildProxyRouteChain(
      activeModels,
      {
        requestedModel,
        defaultTask,
        strategy: options.defaultStrategy,
        configuredProviders: options.configuredProviders,
        alwaysFreeOnly: options.alwaysFreeOnly,
        zeroTrainingOnly: options.zeroTrainingOnly,
        toolsOnly: options.toolsOnly,
        minContext: options.minContext,
      },
      cooldowns
    );
  }

  async function callCandidate(
    candidate: ScoredCandidate,
    openAiBody: Record<string, unknown>,
    hopIndex: number,
    externalAbort?: AbortSignal,
    budget?: RequestAttemptBudget
  ): Promise<UpstreamAttemptSuccess | UpstreamAttemptError> {
    const slug = candidate.offering.provider_slug;
    if (budget && (budget.remaining <= 0 || budget.deadlineAt <= nowFn())) {
      return {
        ok: false,
        provider: slug,
        model: candidate.offering.provider_model_id,
        status: 503,
        detail: budget.deadlineAt <= nowFn()
          ? 'Request total time budget exhausted'
          : 'Request upstream attempt budget exhausted',
        budgetExhausted: true,
      };
    }
    if (!cooldowns.engine.acquireHalfOpenProbe(slug, candidate.offering.provider_model_id)) {
      return {
        ok: false,
        provider: slug,
        model: candidate.offering.provider_model_id,
        status: 503,
        detail: 'Half-open recovery probe already in flight',
      };
    }
    const keyPool = getProviderApiKeys(slug, env);
    const maxKeyAttempts = Math.max(1, keyPool.length);

    for (let keyAttempt = 0; keyAttempt < maxKeyAttempts; keyAttempt += 1) {
      const selectedKey = keyPool.length > 0 ? quotaTracker.selectKey(slug, keyPool) : undefined;
      if (keyPool.length > 0 && selectedKey === null) {
        return {
          ok: false,
          provider: slug,
          model: candidate.offering.provider_model_id,
          status: 429,
          detail: 'All configured API keys for provider are in cooldown',
        };
      }

      const hopTimeout = Math.min(
        maxRequestTimeoutMs,
        candidate.hopTimeoutMs,
        budget ? Math.max(1, budget.deadlineAt - nowFn()) : Number.POSITIVE_INFINITY
      );
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), hopTimeout);
      const onExternalAbort = () => controller.abort();
      externalAbort?.addEventListener('abort', onExternalAbort, { once: true });

      const callStartedMs = nowFn();
      try {
        if (budget && (budget.remaining <= 0 || budget.deadlineAt <= nowFn())) {
          return {
            ok: false,
            provider: slug,
            model: candidate.offering.provider_model_id,
            status: 503,
            detail: budget.deadlineAt <= nowFn()
              ? 'Request total time budget exhausted'
              : 'Request upstream attempt budget exhausted',
            budgetExhausted: true,
          };
        }
        const upstream = buildUpstreamChatRequest(
          candidate.offering,
          openAiBody,
          env,
          selectedKey ?? undefined
        );
        if (budget) budget.remaining -= 1;
        const upstreamRes = await fetchFn(upstream.url, {
          method: 'POST',
          headers: upstream.headers,
          body: upstream.body,
          signal: controller.signal,
        });

        quotaTracker.recordRateLimitHeaders(slug, selectedKey ?? null, upstreamRes.headers);

        if (!upstreamRes.ok) {
          const errText = (await upstreamRes.text().catch(() => ''))
            .slice(0, 240)
            .replace(/\s+/g, ' ')
            .trim();

          if (
            selectedKey &&
            (upstreamRes.status === 429 ||
              upstreamRes.status === 401 ||
              upstreamRes.status === 402 ||
              upstreamRes.status === 403)
          ) {
            const keyCooldownMs =
              upstreamRes.status === 429
                ? (parseResetDurationMs(upstreamRes.headers.get('retry-after'), nowFn()) ?? 30_000)
                : 15 * 60_000;
            quotaTracker.markKeyRateLimited(
              slug,
              selectedKey,
              keyCooldownMs,
              `http_${upstreamRes.status}`
            );
            if (keyPool.length > 1) {
              const nextKey = quotaTracker.selectKey(slug, keyPool);
              if (nextKey && (!budget || budget.remaining > 0)) {
                options.onLog?.(
                  `[gen2:key-rotate] ${slug}:${candidate.offering.provider_model_id} hit HTTP ${upstreamRes.status} — rotating to next API key`
                );
                continue;
              }
            }
          }

          const failure = cooldowns.engine.recordFailure(
            slug,
            candidate.offering.provider_model_id,
            upstreamRes.status,
            upstreamRes.headers.get('retry-after'),
            errText
          );
          reliabilitySaver?.schedule();
          if (upstreamRes.status === 429) {
            maybeReport429(slug, candidate.offering.provider_model_id);
          }
          enqueueHealthReport(
            slug,
            candidate.offering.provider_model_id,
            false,
            null,
            upstreamRes.status
          );
          options.onLog?.(
            `[gen2:failover] ${slug}:${candidate.offering.provider_model_id} -> HTTP ${upstreamRes.status} [${failure.kind}] (cooldown ${Math.round(failure.cooldownMs / 1000)}s${failure.circuitOpened ? ', circuit OPEN' : ''})`
          );
          return {
            ok: false,
            provider: slug,
            model: candidate.offering.provider_model_id,
            status: upstreamRes.status,
            detail: errText || upstreamRes.statusText,
          };
        }

        const response = Array.isArray(openAiBody.tools) && openAiBody.tools.length
          ? await checkAgentResponse(upstreamRes, openAiBody.stream === true)
          : upstreamRes;
        const ttftMs = Math.max(1, nowFn() - callStartedMs);
        cooldowns.markSuccess(slug, candidate.offering.provider_model_id, ttftMs);
        enqueueHealthReport(slug, candidate.offering.provider_model_id, true, ttftMs, 200);
        reliabilitySaver?.schedule();

        return {
          ok: true,
          candidate,
          response,
          ttftMs,
          hopIndex,
        };
      } catch (error) {
        const isAbort = error instanceof Error && error.name === 'AbortError';
        if (externalAbort?.aborted) {
          return {
            ok: false,
            provider: slug,
            model: candidate.offering.provider_model_id,
            status: 499,
            detail: 'Cancelled by hedge winner',
          };
        }
        const status = isAbort ? 504 : 503;
        const message = isAbort
          ? `Upstream timeout after ${hopTimeout}ms`
          : error instanceof Error
            ? error.message
            : String(error);
        cooldowns.engine.recordFailure(
          slug,
          candidate.offering.provider_model_id,
          status,
          null,
          message
        );
        reliabilitySaver?.schedule();
        options.onLog?.(
          `[gen2:failover] ${slug}:${candidate.offering.provider_model_id} -> ${message}`
        );
        return {
          ok: false,
          provider: slug,
          model: candidate.offering.provider_model_id,
          status,
          detail: message,
        };
      } finally {
        clearTimeout(timer);
        externalAbort?.removeEventListener('abort', onExternalAbort);
      }
    }

    return {
      ok: false,
      provider: slug,
      model: candidate.offering.provider_model_id,
      status: 429,
      detail: 'All API keys in pool exhausted',
    };
  }

  /**
   * Staggered dual-provider hedged race: starts hop 0 immediately; if it hasn't produced
   * headers within `hedgeDelayMs`, starts hop 1 in parallel and returns the first 200 OK.
   */
  async function executeHedgedPair(
    primary: ScoredCandidate,
    secondary: ScoredCandidate,
    openAiBody: Record<string, unknown>,
    hedgeDelayMs: number,
    budget: RequestAttemptBudget
  ): Promise<{
    winner: UpstreamAttemptSuccess | null;
    attempts: UpstreamAttemptError[];
    hedgedWin: boolean;
  }> {
    const attempts: UpstreamAttemptError[] = [];
    const primaryAbort = new AbortController();
    const secondaryAbort = new AbortController();

    const p0 = callCandidate(primary, openAiBody, 0, primaryAbort.signal, budget);

    const earlyResult = await Promise.race([
      p0.then((r) => ({ tag: 'p0' as const, r })),
      new Promise<{ tag: 'timer' }>((resolve) =>
        setTimeout(() => resolve({ tag: 'timer' }), hedgeDelayMs)
      ),
    ]);

    if (earlyResult.tag === 'p0') {
      if (earlyResult.r.ok) {
        return { winner: earlyResult.r, attempts, hedgedWin: false };
      }
      if (!earlyResult.r.budgetExhausted) attempts.push(earlyResult.r);
      const r1 = await callCandidate(secondary, openAiBody, 1, undefined, budget);
      if (r1.ok) {
        return { winner: r1, attempts, hedgedWin: false };
      }
      if (!r1.budgetExhausted) attempts.push(r1);
      return { winner: null, attempts, hedgedWin: false };
    }

    // Primary didn't answer within hedgeDelayMs — launch secondary in parallel
    const p1 = callCandidate(secondary, openAiBody, 1, secondaryAbort.signal, budget);

    return new Promise((resolve) => {
      let settled = false;
      let failures = 0;

      const onResult = (res: UpstreamAttemptSuccess | UpstreamAttemptError, isSecondary: boolean) => {
        if (settled) {
          if (res.ok) {
            void res.response.body?.cancel().catch(() => {});
          }
          return;
        }
        if (res.ok) {
          settled = true;
          if (isSecondary) {
            primaryAbort.abort();
          } else {
            secondaryAbort.abort();
          }
          resolve({ winner: res, attempts, hedgedWin: isSecondary });
          return;
        }
        if (!res.budgetExhausted) attempts.push(res);
        failures += 1;
        if (failures >= 2) {
          settled = true;
          resolve({ winner: null, attempts, hedgedWin: false });
        }
      };

      void p0.then((r) => onResult(r, false));
      void p1.then((r) => onResult(r, true));
    });
  }

  /**
   * 2-stage verify-cascade for high-stakes non-streaming requests:
   * Stage 1 generates an initial draft with a fast cross-family model; Stage 2 asks a
   * frontier verifier model to critique, fix any errors, and emit the final verified answer.
   */
  async function tryVerifyCascade(
    plan: CascadePlan,
    openAiBody: Record<string, unknown>,
    clientSignal: AbortSignal | undefined,
    budget: RequestAttemptBudget,
    attempts: UpstreamAttemptError[]
  ): Promise<UpstreamAttemptSuccess | null> {
    if (
      !plan.verifyPair ||
      openAiBody.stream === true ||
      (Array.isArray(openAiBody.tools) && openAiBody.tools.length > 0)
    ) {
      return null;
    }

    const { drafter, verifier } = plan.verifyPair;
    const draftAttempt = await callCandidate(
      drafter,
      { ...openAiBody, stream: false },
      0,
      clientSignal,
      budget
    );
    if (!draftAttempt.ok) {
      if (!draftAttempt.budgetExhausted) attempts.push(draftAttempt);
      return null;
    }

    let draftText = '';
    try {
      const draftJson = (await draftAttempt.response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      if (draftJson.usage) {
        recordUsage(draftJson.usage.prompt_tokens ?? 0, draftJson.usage.completion_tokens ?? 0);
      }
      draftText = draftJson.choices?.[0]?.message?.content?.trim() ?? '';
    } catch {
      return null;
    }

    if (!draftText) return null;

    const origMessages = Array.isArray(openAiBody.messages) ? openAiBody.messages : [];
    const verifyBody: Record<string, unknown> = {
      ...openAiBody,
      stream: false,
      messages: [
        ...origMessages,
        {
          role: 'assistant',
          content: draftText,
        },
        {
          role: 'user',
          content:
            'Carefully verify the answer above for factual, logical, mathematical, or code bugs. If it is already optimal and bug-free, output a clean final version; otherwise fix every flaw and return the corrected complete answer directly without meta-commentary.',
        },
      ],
    };

    const verifyAttempt = await callCandidate(verifier, verifyBody, 1, undefined, budget);
    if (!verifyAttempt.ok) {
      if (!verifyAttempt.budgetExhausted) attempts.push(verifyAttempt);
      return null;
    }

    stats.verifyCascades += 1;
    return verifyAttempt;
  }

  async function writeSuccessResponse(
    req: IncomingMessage,
    res: ServerResponse,
    params: {
      protocol: 'openai' | 'anthropic';
      requestedModel: string;
      openAiBody: Record<string, unknown>;
      plan: CascadePlan;
      winner: UpstreamAttemptSuccess;
      startedMs: number;
      failoverCount: number;
    }
  ): Promise<void> {
    const { winner, plan, failoverCount } = params;
    const upstreamRes = winner.response;
    const contentType =
      upstreamRes.headers.get('content-type') ??
      (params.openAiBody.stream === true
        ? 'text/event-stream; charset=utf-8'
        : 'application/json');

    const isStreaming =
      params.openAiBody.stream === true ||
      contentType.toLowerCase().includes('text/event-stream');

    const routeHeaders: Record<string, string> = {
      ...CORS_HEADERS,
      'X-FreeBench-Router-Version': '2',
      'X-FreeBench-Detected-Task': plan.analysis.task,
      'X-FreeBench-Complexity': plan.analysis.complexity,
      'X-FreeBench-Cascade-Strategy': plan.strategy,
      'X-FreeBench-Score': String(winner.candidate.scores.total),
      'X-FreeBench-Pruned-Count': String(plan.prunedCount),
      'X-FreeBench-Provider': winner.candidate.offering.provider_slug,
      'X-FreeBench-Model': winner.candidate.offering.provider_model_id,
      'X-FreeBench-Canonical-Id': winner.candidate.canonicalId,
      'X-FreeBench-Failovers': String(failoverCount),
    };

    if (params.protocol === 'anthropic') {
      if (isStreaming && upstreamRes.body) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          ...routeHeaders,
        });
        const streamAbort = new AbortController();
        const abortOnClose = () => {
          if (!res.writableEnded) streamAbort.abort();
        };
        res.on('close', abortOnClose);
        try {
          await pipeOpenAiStreamAsAnthropicSse(
            upstreamRes.body,
            res,
            params.requestedModel,
            (u) => recordUsage(u.promptTokens, u.completionTokens),
            { signal: streamAbort.signal, idleTimeoutMs: 30_000 }
          );
        } finally {
          res.off('close', abortOnClose);
          res.end();
        }
      } else {
        const rawText = await upstreamRes.text();
        const openAiJson = JSON.parse(rawText) as Record<string, unknown>;
        const anthropicPayload = openAiToAnthropicResponse(
          openAiJson,
          params.requestedModel
        );
        const usageObj = openAiJson.usage as
          | { prompt_tokens?: number; completion_tokens?: number }
          | undefined;
        if (usageObj) {
          recordUsage(usageObj.prompt_tokens ?? 0, usageObj.completion_tokens ?? 0);
        }
        sendJson(res, 200, anthropicPayload, routeHeaders);
      }
    } else {
      res.writeHead(200, {
        'Content-Type': contentType,
        ...routeHeaders,
      });

      if (isStreaming && upstreamRes.body) {
        const reader = upstreamRes.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';
        const idleTimeoutMs = 30_000;
        const abortOnClose = () => {
          if (!res.writableEnded) {
            void reader.cancel().catch(() => {});
          }
        };
        res.on('close', abortOnClose);
        try {
          while (true) {
            let timer: NodeJS.Timeout | null = null;
            const readResult = await Promise.race([
              reader.read(),
              new Promise<never>((_, reject) => {
                timer = setTimeout(() => {
                  void reader.cancel().catch(() => {});
                  reject(new Error(`Upstream SSE idle timeout after ${idleTimeoutMs}ms`));
                }, idleTimeoutMs);
              }),
            ]).finally(() => {
              if (timer) clearTimeout(timer);
            });
            const { done, value } = readResult;
            if (done) break;
            if (value) {
              sseBuffer += decoder.decode(value, { stream: true });
              const lines = sseBuffer.split(/\r?\n/);
              sseBuffer = lines.pop() ?? '';
              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:')) continue;
                const dataStr = trimmed.slice(5).trim();
                if (!dataStr || dataStr === '[DONE]') continue;
                try {
                  const frame = JSON.parse(dataStr) as {
                    usage?: { prompt_tokens?: number; completion_tokens?: number };
                  };
                  if (frame.usage) {
                    recordUsage(
                      frame.usage.prompt_tokens ?? 0,
                      frame.usage.completion_tokens ?? 0
                    );
                  }
                } catch {
                  // Ignore partial/non-JSON SSE frames.
                }
              }

              const canContinue = res.write(Buffer.from(value));
              if (!canContinue && !res.writableEnded) {
                await once(res, 'drain');
              }
            }
          }
        } finally {
          res.off('close', abortOnClose);
          res.end();
        }
      } else {
        const buf = Buffer.from(await upstreamRes.arrayBuffer());
        try {
          const parsed = JSON.parse(buf.toString('utf8')) as {
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          if (parsed.usage) {
            recordUsage(
              parsed.usage.prompt_tokens ?? 0,
              parsed.usage.completion_tokens ?? 0
            );
          }
        } catch {
          // Non-JSON upstream responses still pass through unmodified.
        }
        res.end(buf);
      }
    }

    stats.succeededRequests += 1;
    recordEvent({
      timestamp: new Date().toISOString(),
      protocol: params.protocol,
      requestedModel: params.requestedModel,
      detectedTask: plan.analysis.task,
      complexity: plan.analysis.complexity,
      strategy: plan.strategy,
      provider: winner.candidate.offering.provider_slug,
      model: winner.candidate.offering.provider_model_id,
      score: winner.candidate.scores.total,
      prunedCount: plan.prunedCount,
      status: 200,
      failovers: failoverCount,
      latencyMs: nowFn() - params.startedMs,
    });
    options.onLog?.(
      `[gen2:200] ${params.requestedModel} (${plan.analysis.task}/${plan.analysis.complexity}/${plan.strategy}) -> ${winner.candidate.offering.provider_slug}:${winner.candidate.offering.provider_model_id} [score=${winner.candidate.scores.total}, pruned=${plan.prunedCount}${failoverCount > 0 ? `, failovers=${failoverCount}` : ''}]`
    );
  }

  async function executeGen2Cascade(
    req: IncomingMessage,
    res: ServerResponse,
    params: {
      protocol: 'openai' | 'anthropic';
      requestedModel: string;
      openAiBody: Record<string, unknown>;
      strategyOverride?: CascadeStrategy;
    }
  ): Promise<void> {
    const startedMs = nowFn();
    const attemptBudget: RequestAttemptBudget = {
      remaining: maxFailovers,
      deadlineAt: startedMs + maxTotalRequestMs,
    };
    const plan = buildGen2CascadePlan(
      activeModels,
      {
        requestedModel: params.requestedModel,
        defaultTask,
        strategy: params.strategyOverride ?? options.defaultStrategy,
        configuredProviders: options.configuredProviders,
        alwaysFreeOnly: options.alwaysFreeOnly,
        zeroTrainingOnly: options.zeroTrainingOnly,
        toolsOnly: options.toolsOnly,
        minContext: options.minContext,
        openAiBody: params.openAiBody,
        maxCandidates: 40,
      },
      cooldowns
    );

    stats.totalPrunedCandidates += plan.prunedCount;
    stats.taskDistribution[plan.analysis.task] =
      (stats.taskDistribution[plan.analysis.task] ?? 0) + 1;

    if (plan.candidates.length === 0) {
      stats.failedRequests += 1;
      recordEvent({
        timestamp: new Date().toISOString(),
        protocol: params.protocol,
        requestedModel: params.requestedModel,
        detectedTask: plan.analysis.task,
        complexity: plan.analysis.complexity,
        strategy: plan.strategy,
        provider: null,
        model: null,
        score: null,
        prunedCount: plan.prunedCount,
        status: 503,
        failovers: 0,
        latencyMs: nowFn() - startedMs,
      });
      sendJson(res, 503, {
        error: {
          message: options.configuredProviders.length
            ? 'No healthy free-tier direct API routes match your prompt requirements and reliability floor.'
            : 'No configured providers match. Check provider keys and the proxy provider filter.',
          type: 'freebench_no_healthy_routes',
          detected_task: plan.analysis.task,
          required_context: plan.analysis.requiredContextWindow,
          pruned_dead_or_cooling: plan.prunedCount,
        },
      });
      return;
    }

    const attempts: UpstreamAttemptError[] = [];

    // Strategy A: 2-stage verify-cascade (non-streaming high-stakes requests)
    if (plan.strategy === 'verify-cascade' && plan.verifyPair && params.openAiBody.stream !== true) {
      const verified = await tryVerifyCascade(
        plan,
        params.openAiBody,
        undefined,
        attemptBudget,
        attempts
      );
      if (verified) {
        await writeSuccessResponse(req, res, {
          protocol: params.protocol,
          requestedModel: params.requestedModel,
          openAiBody: params.openAiBody,
          plan,
          winner: verified,
          startedMs,
          failoverCount: 0,
        });
        return;
      }
    }

    let startIdx = 0;

    // Strategy B: Staggered dual-provider hedged race on top 2 diverse candidates
    if (plan.strategy === 'hedged-fast' && plan.candidates.length >= 2 && plan.hedgeDelayMs) {
      const hedged = await executeHedgedPair(
        plan.candidates[0]!,
        plan.candidates[1]!,
        params.openAiBody,
        plan.hedgeDelayMs,
        attemptBudget
      );
      attempts.push(...hedged.attempts);
      if (hedged.winner) {
        if (hedged.hedgedWin) stats.hedgedWins += 1;
        await writeSuccessResponse(req, res, {
          protocol: params.protocol,
          requestedModel: params.requestedModel,
          openAiBody: params.openAiBody,
          plan,
          winner: hedged.winner,
          startedMs,
          failoverCount: hedged.attempts.length,
        });
        return;
      }
      startIdx = 2;
      stats.failovers += hedged.attempts.length;
    }

    // Sequential diverse cascade failover across remaining healthy candidates
    const candidates = plan.candidates;
    for (let idx = startIdx; idx < candidates.length; idx += 1) {
      if (attemptBudget.remaining <= 0) break;
      const candidate = candidates[idx]!;
      if (idx > 0) stats.failovers += 1;

      const result = await callCandidate(candidate, params.openAiBody, idx, undefined, attemptBudget);
      if (result.ok) {
        await writeSuccessResponse(req, res, {
          protocol: params.protocol,
          requestedModel: params.requestedModel,
          openAiBody: params.openAiBody,
          plan,
          winner: result,
          startedMs,
          failoverCount: attempts.length,
        });
        return;
      }
      attempts.push(result);
      if (result.budgetExhausted) break;
    }

    stats.failedRequests += 1;
    const allRateLimited = attempts.length > 0 && attempts.every((a) => a.status === 429);
    const finalStatus = allRateLimited ? 429 : 502;
    recordEvent({
      timestamp: new Date().toISOString(),
      protocol: params.protocol,
      requestedModel: params.requestedModel,
      detectedTask: plan.analysis.task,
      complexity: plan.analysis.complexity,
      strategy: plan.strategy,
      provider: attempts[attempts.length - 1]?.provider ?? null,
      model: attempts[attempts.length - 1]?.model ?? null,
      score: null,
      prunedCount: plan.prunedCount,
      status: finalStatus,
      failovers: Math.max(0, attempts.length - 1),
      latencyMs: nowFn() - startedMs,
    });
    sendJson(res, finalStatus, {
      error: {
        message: 'All healthy free-tier upstream routes failed or are rate-limited.',
        type: 'freebench_proxy_error',
        detected_task: plan.analysis.task,
        strategy: plan.strategy,
        pruned_count: plan.prunedCount,
        attempts,
      },
    });
  }

  async function handleChatCompletions(
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<void> {
    stats.totalRequests += 1;
    let body: Record<string, unknown>;

    try {
      body = await readJsonBody(req);
    } catch (error) {
      stats.failedRequests += 1;
      sendJson(res, 400, {
        error: {
          message: error instanceof Error ? error.message : 'Invalid JSON request body',
          type: 'invalid_request_error',
        },
      });
      return;
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      stats.failedRequests += 1;
      sendJson(res, 400, {
        error: {
          message: "'messages' must be a non-empty array",
          type: 'invalid_request_error',
        },
      });
      return;
    }

    const requestedModel = typeof body.model === 'string' ? body.model : 'freebench/auto';
    await executeGen2Cascade(req, res, {
      protocol: 'openai',
      requestedModel,
      openAiBody: body,
      strategyOverride: parseHeaderStrategy(req),
    });
  }

  async function handleAnthropicMessages(
    req: IncomingMessage,
    res: ServerResponse
  ): Promise<void> {
    stats.totalRequests += 1;
    let body: Record<string, unknown>;

    try {
      body = await readJsonBody(req);
    } catch (error) {
      stats.failedRequests += 1;
      sendJson(res, 400, {
        type: 'error',
        error: {
          type: 'invalid_request_error',
          message: error instanceof Error ? error.message : 'Invalid JSON request body',
        },
      });
      return;
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      stats.failedRequests += 1;
      sendJson(res, 400, {
        type: 'error',
        error: {
          type: 'invalid_request_error',
          message: "'messages' must be a non-empty array",
        },
      });
      return;
    }

    const requestedModel = typeof body.model === 'string' ? body.model : 'freebench/auto';
    const openAiBody = anthropicToOpenAiRequest(body);
    await executeGen2Cascade(req, res, {
      protocol: 'anthropic',
      requestedModel,
      openAiBody,
      strategyOverride: parseHeaderStrategy(req),
    });
  }

  const server = http.createServer((req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0];

    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    if (req.method === 'GET' && (urlPath === '/ui' || urlPath === '/')) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        ...CORS_HEADERS,
      });
      res.end(renderProxyDashboardHtml());
      return;
    }

    if (req.method === 'GET' && urlPath === '/health') {
      const samplePlan = buildGen2CascadePlan(
        activeModels,
        {
          requestedModel: 'freebench/auto',
          defaultTask,
          strategy: options.defaultStrategy,
          configuredProviders: options.configuredProviders,
          alwaysFreeOnly: options.alwaysFreeOnly,
          zeroTrainingOnly: options.zeroTrainingOnly,
          toolsOnly: options.toolsOnly,
          minContext: options.minContext,
        },
        cooldowns
      );

      const topRoutes = samplePlan.candidates.slice(0, 8).map((c) => ({
        canonical_id: c.canonicalId,
        display_name: c.displayName,
        provider_slug: c.offering.provider_slug,
        provider_model_id: c.offering.provider_model_id,
        role: c.role,
        gen2_score: c.scores.total,
        score_breakdown: c.scores,
        remaining_cooldown_ms: c.remainingCooldownMs,
        uptime_7d: c.offering.uptime_7d ?? null,
        ttft_ms: c.offering.ttft_ms ?? null,
        rate_limit_reports_24h: c.offering.rate_limit_reports_24h ?? 0,
      }));

      sendJson(res, 200, {
        status: 'ok',
        router_version: 2,
        version: APP_VERSION,
        catalog_source: catalogSource,
        default_task: defaultTask,
        reliability_policy: cooldowns.engine.getPolicy(),
        active_providers: options.configuredProviders,
        active_cooldowns: cooldowns.getActiveCooldowns(),
        active_key_cooldowns: quotaTracker.getActiveKeyCooldowns(),
        pruned_dead_endpoints: samplePlan.prunedReasons.slice(0, 25),
        endpoint_telemetry: cooldowns.engine.getTelemetrySnapshots().slice(0, 30),
        top_routes: topRoutes,
        report_429_enabled: Boolean(options.report429),
        report_health_enabled: Boolean(options.reportHealth),
        stats: {
          ...stats,
          taskDistribution: { ...stats.taskDistribution },
          recentEvents: [...stats.recentEvents],
        },
      });
      return;
    }

    if (req.method === 'GET' && (urlPath === '/v1/models' || urlPath === '/models')) {
      const created = Math.floor(Date.now() / 1000);
      const virtualEntries = Object.keys(VIRTUAL_MODEL_TASKS).map((id) => ({
        id,
        object: 'model',
        created,
        owned_by: 'freebench',
      }));
      const seen = new Set<string>(Object.keys(VIRTUAL_MODEL_TASKS));
      const concreteEntries = getRoutes('freebench/auto')
        .filter((c) => {
          const id = `freebench/${c.canonicalId}`;
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        })
        .slice(0, 25)
        .map((c) => ({
          id: `freebench/${c.canonicalId}`,
          object: 'model',
          created,
          owned_by: c.offering.provider_slug,
        }));

      sendJson(res, 200, {
        object: 'list',
        data: [...virtualEntries, ...concreteEntries],
      });
      return;
    }

    if (
      req.method === 'POST' &&
      (urlPath === '/v1/explain' || urlPath === '/explain')
    ) {
      void (async () => {
        let parsed: Record<string, unknown>;
        try {
          parsed = await readJsonBody(req);
        } catch {
          sendJson(res, 400, { error: { message: 'Invalid JSON request body' } });
          return;
        }
        const requestedModel =
          typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : 'freebench/auto';
        const strategy = parseHeaderStrategy(req) ?? options.defaultStrategy;
        const plan = buildGen2CascadePlan(
          activeModels,
          {
            requestedModel,
            defaultTask,
            strategy,
            configuredProviders: options.configuredProviders,
            alwaysFreeOnly: options.alwaysFreeOnly,
            zeroTrainingOnly: options.zeroTrainingOnly,
            toolsOnly: options.toolsOnly,
            minContext: options.minContext,
            openAiBody: parsed,
          },
          cooldowns
        );
        sendJson(res, 200, {
          router_version: 2,
          requested_model: requestedModel,
          strategy: plan.strategy,
          analysis: plan.analysis,
          hedge_delay_ms: plan.hedgeDelayMs ?? null,
          verify_pair: plan.verifyPair
            ? {
                drafter: `${plan.verifyPair.drafter.offering.provider_slug}:${plan.verifyPair.drafter.offering.provider_model_id}`,
                verifier: `${plan.verifyPair.verifier.offering.provider_slug}:${plan.verifyPair.verifier.offering.provider_model_id}`,
              }
            : null,
          candidates: plan.candidates.map((c) => ({
            canonical_id: c.canonicalId,
            display_name: c.displayName,
            provider_slug: c.offering.provider_slug,
            provider_model_id: c.offering.provider_model_id,
            role: c.role,
            hop_timeout_ms: c.hopTimeoutMs,
            scores: c.scores,
          })),
          pruned_count: plan.prunedCount,
          pruned_reasons: plan.prunedReasons.slice(0, 25),
        });
      })().catch((err) => {
        if (!res.headersSent) {
          sendJson(res, 500, {
            error: { message: err instanceof Error ? err.message : String(err) },
          });
        }
      });
      return;
    }

    const handleAsyncError = (err: unknown) => {
      stats.failedRequests += 1;
      const msg = err instanceof Error ? err.message : String(err);
      options.onLog?.(`[gen2:error] unhandled proxy error: ${msg}`);
      if (!res.headersSent) {
        sendJson(res, 502, {
          error: { message: `Proxy error: ${msg}`, type: 'proxy_internal_error' },
        });
      } else if (!res.writableEnded) {
        res.end();
      }
    };

    if (
      req.method === 'POST' &&
      (urlPath === '/v1/chat/completions' || urlPath === '/chat/completions')
    ) {
      void handleChatCompletions(req, res).catch(handleAsyncError);
      return;
    }

    if (req.method === 'POST' && (urlPath === '/v1/messages' || urlPath === '/messages')) {
      void handleAnthropicMessages(req, res).catch(handleAsyncError);
      return;
    }

    sendJson(res, 404, {
      error: {
        message: `Unsupported endpoint: ${req.method} ${urlPath}`,
        type: 'not_found_error',
      },
    });
  });

  async function start(): Promise<{ host: string; port: number; baseUrl: string }> {
    if (options.refreshCatalog && refreshIntervalMs > 0) {
      refreshTimer = setInterval(() => {
        void options
          .refreshCatalog?.()
          .then((fresh) => {
            if (fresh && fresh.models.length > 0) {
              activeModels = fresh.models;
              catalogSource = fresh.source;
              options.onLog?.(
                `[gen2:catalog] refreshed ${fresh.models.length} models from ${fresh.source}`
              );
            }
          })
          .catch(() => {});
      }, refreshIntervalMs);
      refreshTimer.unref?.();
    }

    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        const addr = server.address();
        const resolvedPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve({
          host,
          port: resolvedPort,
          baseUrl: `http://${host}:${resolvedPort}`,
        });
      });
    });
  }

  async function stop(): Promise<void> {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    await flushHealthReports();
    reliabilitySaver?.flush();
    reliabilitySaver?.dispose();
    return new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
      server.closeIdleConnections?.();
    });
  }

  return {
    server,
    start,
    stop,
    getStats: () => ({
      ...stats,
      taskDistribution: { ...stats.taskDistribution },
      recentEvents: [...stats.recentEvents],
    }),
    getRoutes,
  };
}
