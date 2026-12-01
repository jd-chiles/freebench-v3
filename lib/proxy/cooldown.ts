import { filterApiModels } from '@/lib/api/router';
import { sortProviderOfferings } from '@/lib/providers/limits';
import type { LeaderboardModel, ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

export const VIRTUAL_MODEL_TASKS: Readonly<Record<string, string>> = {
  'freebench/auto': 'auto',
  'freebench/agentic-coding': 'agentic-coding',
  'freebench/coding': 'coding',
  'freebench/reasoning': 'reasoning',
  'freebench/math': 'math',
  'freebench/tools': 'tool-calling',
  'freebench/vision': 'vision',
  'freebench/long-context': 'long-context',
};

export interface ProxyRouteOptions {
  requestedModel?: string;
  defaultTask: string;
  configuredProviders: ProviderSlug[];
  alwaysFreeOnly?: boolean;
  zeroTrainingOnly?: boolean;
  toolsOnly?: boolean;
  minContext?: number;
}

export interface ProxyRouteCandidate {
  canonicalId: string;
  displayName: string;
  offering: ProviderOffering;
  remainingCooldownMs: number;
}

interface CooldownEntry {
  until: number;
  reason: string;
}

/**
 * Computes the cooldown duration (ms) for an upstream HTTP failure status and headers.
 */
export function parseCooldownMs(
  status: number,
  retryAfterHeader: string | null,
  bodyText: string = ''
): number {
  if (retryAfterHeader) {
    const secs = Number(retryAfterHeader);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(300_000, Math.max(5_000, Math.round(secs * 1000)));
    }
  }

  const bodyMatch = bodyText.match(/try again in\s+(\d+(?:\.\d+)?)\s*(ms|s)\b/i);
  if (bodyMatch?.[1] && bodyMatch?.[2]) {
    const val = Number(bodyMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      const ms = bodyMatch[2].toLowerCase() === 'ms' ? Math.round(val) : Math.round(val * 1000);
      return Math.min(300_000, Math.max(5_000, ms));
    }
  }

  if (status === 429) return 60_000;
  if (status === 401 || status === 403) return 300_000;
  if (status === 404) return 120_000;
  return 20_000;
}

/**
 * Tracks per-endpoint and per-provider cooldown windows after rate limits or upstream errors.
 */
export class CooldownTracker {
  private readonly entries = new Map<string, CooldownEntry>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  private pruneExpired(currentMs: number): void {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.until <= currentMs) {
        this.entries.delete(key);
      }
    }
  }

  /**
   * Marks an endpoint (and, for 429/401/403, its provider) as temporarily cooled down.
   */
  markFailure(
    providerSlug: ProviderSlug,
    modelId: string,
    status: number,
    retryAfterHeader: string | null = null,
    bodyText: string = '',
    reason?: string
  ): number {
    const currentMs = this.now();
    const durationMs = parseCooldownMs(status, retryAfterHeader, bodyText);
    const until = currentMs + durationMs;
    const label = reason ?? `HTTP ${status}`;

    this.entries.set(`${providerSlug}:${modelId}`, { until, reason: label });
    if (status === 429 || status === 401 || status === 403) {
      this.entries.set(`provider:${providerSlug}`, { until, reason: label });
    }
    return durationMs;
  }

  /**
   * Returns remaining cooldown milliseconds for `(providerSlug, modelId)`, or `0` if ready.
   */
  getRemainingCooldownMs(providerSlug: ProviderSlug, modelId: string): number {
    const currentMs = this.now();
    this.pruneExpired(currentMs);
    const modelEntry = this.entries.get(`${providerSlug}:${modelId}`);
    const providerEntry = this.entries.get(`provider:${providerSlug}`);
    const maxUntil = Math.max(modelEntry?.until ?? 0, providerEntry?.until ?? 0);
    return maxUntil > currentMs ? maxUntil - currentMs : 0;
  }

  /**
   * Returns `true` if neither the endpoint nor its provider is currently in cooldown.
   */
  isAvailable(providerSlug: ProviderSlug, modelId: string): boolean {
    return this.getRemainingCooldownMs(providerSlug, modelId) === 0;
  }

  /**
   * Lists all currently active cooldown windows.
   */
  getActiveCooldowns(): Array<{ key: string; remainingMs: number; reason: string }> {
    const currentMs = this.now();
    this.pruneExpired(currentMs);
    return Array.from(this.entries.entries()).map(([key, entry]) => ({
      key,
      remainingMs: Math.max(0, entry.until - currentMs),
      reason: entry.reason,
    }));
  }
}

const SLOW_TTFT_THRESHOLD_MS = 15_000;

function sortOfferingsByHealth(offerings: ProviderOffering[]): ProviderOffering[] {
  const baseSorted = sortProviderOfferings(offerings);
  return [...baseSorted].sort((a, b) => {
    const aUnhealthy = a.last_probe_ok === false ? 1 : 0;
    const bUnhealthy = b.last_probe_ok === false ? 1 : 0;
    if (aUnhealthy !== bUnhealthy) return aUnhealthy - bUnhealthy;

    const aSlow = a.ttft_ms != null && a.ttft_ms >= SLOW_TTFT_THRESHOLD_MS ? 1 : 0;
    const bSlow = b.ttft_ms != null && b.ttft_ms >= SLOW_TTFT_THRESHOLD_MS ? 1 : 0;
    if (aSlow !== bSlow) return aSlow - bSlow;

    const aReports = a.rate_limit_reports_24h ?? 0;
    const bReports = b.rate_limit_reports_24h ?? 0;
    const aElevated429 = aReports >= 3 ? 1 : 0;
    const bElevated429 = bReports >= 3 ? 1 : 0;
    if (aElevated429 !== bElevated429) return aElevated429 - bElevated429;

    const aUptime = a.uptime_7d ?? 100;
    const bUptime = b.uptime_7d ?? 100;
    if (aUptime !== bUptime) return bUptime - aUptime;

    if (aReports !== bReports) return aReports - bReports;

    const aTtft = a.ttft_ms ?? Number.MAX_SAFE_INTEGER;
    const bTtft = b.ttft_ms ?? Number.MAX_SAFE_INTEGER;
    if (aTtft !== bTtft) return aTtft - bTtft;

    return 0;
  });
}

/**
 * Builds an ordered list of direct-API failover routes for a requested virtual alias
 * (`freebench/auto`, `freebench/coding`, ...) or canonical model ID, placing active
 * non-cooled-down endpoints ahead of cooled-down fallbacks.
 */
export function buildProxyRouteChain(
  models: LeaderboardModel[],
  options: ProxyRouteOptions,
  cooldowns: CooldownTracker
): ProxyRouteCandidate[] {
  if (options.configuredProviders.length === 0) return [];

  const requested = (options.requestedModel ?? 'freebench/auto').trim();
  const mappedVirtual = VIRTUAL_MODEL_TASKS[requested];
  const params = new URLSearchParams();
  params.set('direct_api', '1');
  params.set('provider', options.configuredProviders.join(','));
  if (options.alwaysFreeOnly) params.set('always_free', '1');
  if (options.zeroTrainingOnly) params.set('zero_training', '1');
  if (options.toolsOnly) params.set('tools', '1');
  if (options.minContext && options.minContext > 0) {
    params.set('min_context', String(options.minContext));
  }

  let matchedModels: LeaderboardModel[];
  if (mappedVirtual) {
    const resolvedTask = mappedVirtual === 'auto' ? options.defaultTask : mappedVirtual;
    params.set('task', resolvedTask);
    matchedModels = filterApiModels(models, params);
  } else {
    const normalizedId = requested.replace(/^freebench\//, '');
    const directCandidates = filterApiModels(models, params).filter(
      (m) => m.canonical_id === normalizedId
    );
    if (directCandidates.length > 0) {
      matchedModels = directCandidates;
    } else {
      params.set('task', options.defaultTask);
      matchedModels = filterApiModels(models, params);
    }
  }

  const ready: ProxyRouteCandidate[] = [];
  const cooling: ProxyRouteCandidate[] = [];

  for (const model of matchedModels) {
    for (const offering of sortOfferingsByHealth(model.providers)) {
      const remainingCooldownMs = cooldowns.getRemainingCooldownMs(
        offering.provider_slug,
        offering.provider_model_id
      );
      const candidate: ProxyRouteCandidate = {
        canonicalId: model.canonical_id,
        displayName: model.display_name,
        offering,
        remainingCooldownMs,
      };
      if (remainingCooldownMs === 0) {
        ready.push(candidate);
      } else {
        cooling.push(candidate);
      }
    }
  }

  cooling.sort((a, b) => a.remainingCooldownMs - b.remainingCooldownMs);
  return [...ready, ...cooling];
}
