import { getProvidersConfig } from '@/lib/providers/types';
import { getSiteUrl } from '@/lib/site';
import type { ProviderSlug } from '@/lib/supabase/types';
import { readProbeOutput } from './output';

export interface ProbeTarget {
  provider_slug: ProviderSlug;
  provider_model_id: string;
  last_probe_at: string | null;
}

export interface DiscoveredRateLimits {
  discovered_rpm: number | null;
  discovered_rpd: number | null;
  discovered_tpm: number | null;
}

export interface CanaryProbeResult {
  provider_slug: ProviderSlug;
  provider_model_id: string;
  ok: boolean;
  http_status: number | null;
  ttft_ms: number | null;
  tokens_per_sec: number | null;
  discovered_rpm: number | null;
  discovered_rpd: number | null;
  discovered_tpm: number | null;
  error_message: string | null;
  probed_at: string;
}

const DEFAULT_PROBE_TIMEOUT_MS = 12_000;

function parsePositiveInt(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().split(/[,;\s]/)[0] ?? '';
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

/**
 * Extracts standardized rate-limit header counts discovered during canary streaming probes.
 */
export function parseRateLimitHeaders(headers: Headers): DiscoveredRateLimits {
  const rpm =
    parsePositiveInt(headers.get('x-ratelimit-limit-requests')) ??
    parsePositiveInt(headers.get('ratelimit-limit'));
  const rpd = parsePositiveInt(headers.get('x-ratelimit-limit-requests-day'));
  const tpm =
    parsePositiveInt(headers.get('x-ratelimit-limit-tokens-minute')) ??
    parsePositiveInt(headers.get('x-ratelimit-limit-tokens'));

  return {
    discovered_rpm: rpm,
    discovered_rpd: rpd,
    discovered_tpm: tpm,
  };
}

export function hasProbeCredentials(
  slug: ProviderSlug,
  env: Record<string, string | undefined> = process.env
): boolean {
  const cfg = getProvidersConfig()[slug];
  if (!cfg || cfg.access_mode === 'harness_only') return false;
  if (slug === 'pollinations' || slug === 'kilo' || slug === 'ovhcloud') return true;
  if (slug === 'cloudflare') {
    return Boolean(env.CLOUDFLARE_ACCOUNT_ID?.trim() && env[cfg.env_var]?.trim());
  }
  return Boolean(env[cfg.env_var]?.trim());
}

/**
 * Selects up to `maxTargets` stalest eligible endpoints using round-robin interleaving
 * across providers that have credentials (or anonymous access).
 */
export function selectStalestProbeTargets(
  targets: ProbeTarget[],
  maxTargets: number = 60,
  env: Record<string, string | undefined> = process.env
): ProbeTarget[] {
  if (maxTargets <= 0) return [];

  const eligible = targets.filter((t) => hasProbeCredentials(t.provider_slug, env));
  if (eligible.length === 0) return [];

  const unprobedByProvider = new Map<ProviderSlug, ProbeTarget[]>();
  const probedByProvider = new Map<ProviderSlug, ProbeTarget[]>();

  for (const target of eligible) {
    const map = target.last_probe_at ? probedByProvider : unprobedByProvider;
    const bucket = map.get(target.provider_slug) ?? [];
    bucket.push(target);
    map.set(target.provider_slug, bucket);
  }

  for (const bucket of unprobedByProvider.values()) {
    bucket.sort((a, b) => a.provider_model_id.localeCompare(b.provider_model_id));
  }
  for (const bucket of probedByProvider.values()) {
    bucket.sort((a, b) => Date.parse(a.last_probe_at!) - Date.parse(b.last_probe_at!));
  }

  const selected: ProbeTarget[] = [];
  const roundRobinDrain = (queues: ProbeTarget[][]) => {
    while (selected.length < maxTargets) {
      let addedInPass = false;
      for (const queue of queues) {
        const next = queue.shift();
        if (!next) continue;
        selected.push(next);
        addedInPass = true;
        if (selected.length >= maxTargets) break;
      }
      if (!addedInPass) break;
    }
  };

  // Phase 1: Ensure never-probed endpoints get their initial 7d reading first.
  roundRobinDrain([...unprobedByProvider.values()]);
  // Phase 2: Refresh stalest previously-probed endpoints with remaining budget.
  if (selected.length < maxTargets) {
    roundRobinDrain([...probedByProvider.values()]);
  }

  return selected;
}

/**
 * Returns `true` when a canary probe failed due to FreeBench's own probe key/account
 * permissions or depleted billing credits (`HTTP 401 / 402 / 403`) rather than a provider outage.
 */
export function isProbeAccountError(
  result: Pick<CanaryProbeResult, 'ok' | 'http_status'>
): boolean {
  return (
    !result.ok &&
    (result.http_status === 401 || result.http_status === 402 || result.http_status === 403)
  );
}

/**
 * Computes 7-day uptime percentage (0-100) from probe boolean samples.
 */
export function compute7dUptimePct(samples: ReadonlyArray<{ ok: boolean }>): number | null {
  if (samples.length === 0) return null;
  const passed = samples.filter((s) => s.ok).length;
  return Math.round((passed / samples.length) * 10_000) / 100;
}

function buildProbeRequest(
  target: ProbeTarget,
  env: Record<string, string | undefined>
): { url: string; init: RequestInit } | null {
  const cfg = getProvidersConfig()[target.provider_slug];
  if (!cfg) return null;

  const apiKey = env[cfg.env_var]?.trim() ?? '';

  if (target.provider_slug === 'google') {
    if (!apiKey) return null;
    const modelPath = encodeURIComponent(target.provider_model_id);
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${modelPath}:streamGenerateContent?alt=sse`,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }],
          generationConfig: { maxOutputTokens: 8 },
        }),
      },
    };
  }

  if (target.provider_slug === 'cloudflare') {
    const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
    if (!accountId || !apiKey) return null;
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
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          max_tokens: 8,
          stream: true,
        }),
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
    if (!apiKey) return null;
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (target.provider_slug === 'openrouter') {
    headers['HTTP-Referer'] = getSiteUrl(env);
    headers['X-Title'] = 'FreeBench';
  }

  return {
    url: `${cfg.api_base_url.replace(/\/$/, '')}/chat/completions`,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: target.provider_model_id,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 8,
        stream: true,
      }),
    },
  };
}

/**
 * Executes a zero-cost 8-token streaming canary probe against a single endpoint.
 * Confirms generated text, measures first-text latency for streaming endpoints, and records quota headers.
 */
export async function probeEndpoint(
  target: ProbeTarget,
  env: Record<string, string | undefined> = process.env
): Promise<CanaryProbeResult> {
  const probedAt = new Date().toISOString();
  const req = buildProbeRequest(target, env);

  if (!req) {
    return {
      provider_slug: target.provider_slug,
      provider_model_id: target.provider_model_id,
      ok: false,
      http_status: null,
      ttft_ms: null,
      tokens_per_sec: null,
      discovered_rpm: null,
      discovered_rpd: null,
      discovered_tpm: null,
      error_message: 'Missing credentials for canary probe',
      probed_at: probedAt,
    };
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), DEFAULT_PROBE_TIMEOUT_MS);
  const startedAt = Date.now();
  let httpStatus: number | null = null;

  try {
    const response = await fetch(req.url, {
      ...req.init,
      signal: controller.signal,
    });
    httpStatus = response.status;
    const limits = parseRateLimitHeaders(response.headers);

    if (!response.ok) {
      await response.body?.cancel();
      return {
        provider_slug: target.provider_slug,
        provider_model_id: target.provider_model_id,
        ok: false,
        http_status: response.status,
        ttft_ms: null,
        tokens_per_sec: null,
        ...limits,
        error_message: `HTTP ${response.status}`,
        probed_at: probedAt,
      };
    }

    const output = await readProbeOutput(response);

    return {
      provider_slug: target.provider_slug,
      provider_model_id: target.provider_model_id,
      ok: output.ok,
      http_status: response.status,
      ttft_ms: output.firstTextAt === null ? null : Math.max(1, output.firstTextAt - startedAt),
      tokens_per_sec: null,
      ...limits,
      error_message: output.ok ? null : 'Probe returned no valid text completion',
      probed_at: probedAt,
    };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return {
      provider_slug: target.provider_slug,
      provider_model_id: target.provider_model_id,
      ok: false,
      http_status: httpStatus,
      ttft_ms: null,
      tokens_per_sec: null,
      discovered_rpm: null,
      discovered_rpd: null,
      discovered_tpm: null,
      error_message: controller.signal.aborted ? 'Canary probe timed out' : 'Canary request or response stream failed',
      probed_at: probedAt,
    };
  } finally {
    clearTimeout(timeoutHandle);
    controller.abort();
  }
}

/**
 * Runs canary probes across targets with bounded concurrency.
 */
export async function runRotatingCanaryProbes(
  targets: ProbeTarget[],
  concurrency: number = 6,
  env: Record<string, string | undefined> = process.env
): Promise<CanaryProbeResult[]> {
  if (targets.length === 0) return [];
  const results: CanaryProbeResult[] = new Array(targets.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, targets.length) }, async () => {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const target = targets[idx];
      if (!target) continue;
      results[idx] = await probeEndpoint(target, env);
    }
  });

  await Promise.all(workers);
  return results;
}
