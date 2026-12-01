import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import {
  anthropicToOpenAiRequest,
  openAiToAnthropicResponse,
  pipeOpenAiStreamAsAnthropicSse,
} from '@/lib/proxy/anthropic';
import {
  buildProxyRouteChain,
  CooldownTracker,
  VIRTUAL_MODEL_TASKS,
  type ProxyRouteCandidate,
} from '@/lib/proxy/cooldown';
import { renderProxyDashboardHtml } from '@/lib/proxy/dashboard';
import { buildUpstreamChatRequest } from '@/lib/proxy/upstream';
import type { LeaderboardModel, ProviderSlug } from '@/lib/supabase/types';
import { APP_VERSION } from '@/lib/version';

export interface ProxyServerOptions {
  models: LeaderboardModel[];
  catalogSource: string;
  configuredProviders: ProviderSlug[];
  defaultTask?: string;
  alwaysFreeOnly?: boolean;
  zeroTrainingOnly?: boolean;
  toolsOnly?: boolean;
  minContext?: number;
  host?: string;
  port?: number;
  maxFailovers?: number;
  requestTimeoutMs?: number;
  refreshIntervalMs?: number;
  report429?: boolean;
  report429Url?: string;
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
  provider: string | null;
  model: string | null;
  status: number;
  failovers: number;
  latencyMs: number;
}

export interface ProxyServerStats {
  totalRequests: number;
  succeededRequests: number;
  failedRequests: number;
  failovers: number;
  promptTokens: number;
  completionTokens: number;
  estimatedSavedUsd: number;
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
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key, anthropic-version',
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

/**
 * Creates an OpenAI-compatible local HTTP failover proxy server backed by FreeBench rankings
 * and automatic HTTP 429/5xx cooldown rotation.
 */
export function createFreeBenchProxyServer(
  options: ProxyServerOptions
): FreeBenchProxyInstance {
  let activeModels = options.models;
  let catalogSource = options.catalogSource;
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4141;
  const defaultTask = options.defaultTask ?? 'agentic-coding';
  const maxFailovers = Math.max(1, options.maxFailovers ?? 6);
  const requestTimeoutMs = Math.max(1000, options.requestTimeoutMs ?? 45_000);
  const refreshIntervalMs = options.refreshIntervalMs ?? 15 * 60_000;
  const env = options.env ?? process.env;
  const fetchFn = options.fetchFn ?? fetch;
  const cooldowns = new CooldownTracker(options.now);

  const stats: ProxyServerStats = {
    totalRequests: 0,
    succeededRequests: 0,
    failedRequests: 0,
    failovers: 0,
    promptTokens: 0,
    completionTokens: 0,
    estimatedSavedUsd: 0,
    recentEvents: [],
    startedAt: new Date().toISOString(),
  };

  const lastReported429 = new Map<string, number>();
  const report429Url = options.report429Url ?? DEFAULT_REPORT_429_URL;
  const nowFn = options.now ?? Date.now;

  function recordUsage(promptTokens: number, completionTokens: number): void {
    const safePrompt = Number.isFinite(promptTokens) && promptTokens > 0 ? promptTokens : 0;
    const safeCompletion =
      Number.isFinite(completionTokens) && completionTokens > 0 ? completionTokens : 0;
    stats.promptTokens += safePrompt;
    stats.completionTokens += safeCompletion;
    // Baseline reference pricing: $2.50 / 1M input tokens + $10.00 / 1M output tokens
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
    void fetchFn(report429Url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider_slug: providerSlug,
        provider_model_id: modelId,
      }),
    }).catch(() => {});
  }

  function getRoutes(requestedModel?: string): ProxyRouteCandidate[] {
    return buildProxyRouteChain(
      activeModels,
      {
        requestedModel,
        defaultTask,
        configuredProviders: options.configuredProviders,
        alwaysFreeOnly: options.alwaysFreeOnly,
        zeroTrainingOnly: options.zeroTrainingOnly,
        toolsOnly: options.toolsOnly,
        minContext: options.minContext,
      },
      cooldowns
    );
  }

  async function executeFailover(
    req: IncomingMessage,
    res: ServerResponse,
    params: {
      protocol: 'openai' | 'anthropic';
      requestedModel: string;
      openAiBody: Record<string, unknown>;
    }
  ): Promise<void> {
    const startedMs = Date.now();
    const chain = getRoutes(params.requestedModel);
    if (chain.length === 0) {
      stats.failedRequests += 1;
      recordEvent({
        timestamp: new Date().toISOString(),
        protocol: params.protocol,
        requestedModel: params.requestedModel,
        provider: null,
        model: null,
        status: 503,
        failovers: 0,
        latencyMs: Date.now() - startedMs,
      });
      sendJson(res, 503, {
        error: {
          message:
            'No free-tier direct API routes match your configured providers and constraints.',
          type: 'freebench_no_routes',
        },
      });
      return;
    }

    const candidates = chain.slice(0, maxFailovers);
    const attempts: Array<{ provider: string; model: string; status: number; detail: string }> =
      [];

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const candidate = candidates[idx]!;
      if (idx > 0) stats.failovers += 1;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), requestTimeoutMs);

      try {
        const upstream = buildUpstreamChatRequest(candidate.offering, params.openAiBody, env);
        const upstreamRes = await fetchFn(upstream.url, {
          method: 'POST',
          headers: upstream.headers,
          body: upstream.body,
          signal: controller.signal,
        });

        if (!upstreamRes.ok) {
          const errText = (await upstreamRes.text().catch(() => ''))
            .slice(0, 240)
            .replace(/\s+/g, ' ')
            .trim();
          const cooldownMs = cooldowns.markFailure(
            candidate.offering.provider_slug,
            candidate.offering.provider_model_id,
            upstreamRes.status,
            upstreamRes.headers.get('retry-after'),
            errText
          );
          if (upstreamRes.status === 429) {
            maybeReport429(
              candidate.offering.provider_slug,
              candidate.offering.provider_model_id
            );
          }
          attempts.push({
            provider: candidate.offering.provider_slug,
            model: candidate.offering.provider_model_id,
            status: upstreamRes.status,
            detail: errText || upstreamRes.statusText,
          });
          options.onLog?.(
            `[failover] ${candidate.offering.provider_slug}:${candidate.offering.provider_model_id} -> HTTP ${upstreamRes.status} (cooldown ${Math.round(cooldownMs / 1000)}s)`
          );
          continue;
        }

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
          'X-FreeBench-Provider': candidate.offering.provider_slug,
          'X-FreeBench-Model': candidate.offering.provider_model_id,
          'X-FreeBench-Canonical-Id': candidate.canonicalId,
          'X-FreeBench-Failovers': String(idx),
        };

        if (params.protocol === 'anthropic') {
          if (isStreaming && upstreamRes.body) {
            res.writeHead(200, {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache',
              ...routeHeaders,
            });
            await pipeOpenAiStreamAsAnthropicSse(
              upstreamRes.body,
              res,
              params.requestedModel,
              (u) => recordUsage(u.promptTokens, u.completionTokens)
            );
            res.end();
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
            const abortOnClose = () => {
              void reader.cancel().catch(() => {});
            };
            req.on('close', abortOnClose);
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value) {
                  res.write(Buffer.from(value));
                }
              }
            } finally {
              req.off('close', abortOnClose);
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
          provider: candidate.offering.provider_slug,
          model: candidate.offering.provider_model_id,
          status: 200,
          failovers: idx,
          latencyMs: Date.now() - startedMs,
        });
        options.onLog?.(
          `[200] ${params.requestedModel} -> ${candidate.offering.provider_slug}:${candidate.offering.provider_model_id}${idx > 0 ? ` (after ${idx} failover${idx === 1 ? '' : 's'})` : ''}`
        );
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        cooldowns.markFailure(
          candidate.offering.provider_slug,
          candidate.offering.provider_model_id,
          503,
          null,
          message,
          message
        );
        attempts.push({
          provider: candidate.offering.provider_slug,
          model: candidate.offering.provider_model_id,
          status: 503,
          detail: message,
        });
        options.onLog?.(
          `[failover] ${candidate.offering.provider_slug}:${candidate.offering.provider_model_id} -> ${message}`
        );
      } finally {
        clearTimeout(timer);
      }
    }

    stats.failedRequests += 1;
    const allRateLimited = attempts.length > 0 && attempts.every((a) => a.status === 429);
    const finalStatus = allRateLimited ? 429 : 502;
    recordEvent({
      timestamp: new Date().toISOString(),
      protocol: params.protocol,
      requestedModel: params.requestedModel,
      provider: attempts[attempts.length - 1]?.provider ?? null,
      model: attempts[attempts.length - 1]?.model ?? null,
      status: finalStatus,
      failovers: Math.max(0, attempts.length - 1),
      latencyMs: Date.now() - startedMs,
    });
    sendJson(res, finalStatus, {
      error: {
        message: 'All configured free-tier upstream routes failed or are rate-limited.',
        type: 'freebench_proxy_error',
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
    await executeFailover(req, res, {
      protocol: 'openai',
      requestedModel,
      openAiBody: body,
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
    await executeFailover(req, res, {
      protocol: 'anthropic',
      requestedModel,
      openAiBody,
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
      const topRoutes = getRoutes('freebench/auto')
        .slice(0, 8)
        .map((r) => ({
          canonical_id: r.canonicalId,
          display_name: r.displayName,
          provider_slug: r.offering.provider_slug,
          provider_model_id: r.offering.provider_model_id,
          remaining_cooldown_ms: r.remainingCooldownMs,
          uptime_7d: r.offering.uptime_7d ?? null,
          ttft_ms: r.offering.ttft_ms ?? null,
          rate_limit_reports_24h: r.offering.rate_limit_reports_24h ?? 0,
        }));
      sendJson(res, 200, {
        status: 'ok',
        version: APP_VERSION,
        catalog_source: catalogSource,
        default_task: defaultTask,
        active_providers: options.configuredProviders,
        active_cooldowns: cooldowns.getActiveCooldowns(),
        top_routes: topRoutes,
        report_429_enabled: Boolean(options.report429),
        stats: {
          ...stats,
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
      (urlPath === '/v1/chat/completions' || urlPath === '/chat/completions')
    ) {
      void handleChatCompletions(req, res);
      return;
    }

    if (req.method === 'POST' && (urlPath === '/v1/messages' || urlPath === '/messages')) {
      void handleAnthropicMessages(req, res);
      return;
    }

    sendJson(res, 404, {
      error: {
        message: `Unsupported endpoint: ${req.method} ${urlPath}`,
        type: 'invalid_request_error',
      },
    });
  });

  let refreshTimer: ReturnType<typeof setInterval> | null = null;

  return {
    server,
    start: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          const addr = server.address();
          const boundPort = typeof addr === 'object' && addr ? addr.port : port;
          if (options.refreshCatalog && refreshIntervalMs > 0) {
            refreshTimer = setInterval(() => {
              void options.refreshCatalog?.().then((next) => {
                if (next && next.models.length > 0) {
                  activeModels = next.models;
                  catalogSource = next.source;
                }
              }).catch(() => {});
            }, refreshIntervalMs);
            refreshTimer.unref();
          }
          resolve({
            host,
            port: boundPort,
            baseUrl: `http://${host}:${boundPort}/v1`,
          });
        });
      }),
    stop: () =>
      new Promise((resolve, reject) => {
        if (refreshTimer) {
          clearInterval(refreshTimer);
          refreshTimer = null;
        }
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
    getStats: () => ({ ...stats }),
    getRoutes,
  };
}
