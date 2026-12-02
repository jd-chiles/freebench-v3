import { getProvidersConfig } from '@/lib/providers/types';
import type { LeaderboardModel, ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

export interface ProviderHealthSummary {
  providerSlug: ProviderSlug;
  displayName: string;
  totalOfferings: number;
  probedCount: number;
  unprobedCount: number;
  avgUptime7d: number | null;
  medianTtftMs: number | null;
  medianTokensPerSec: number | null;
  rateLimitReports24h: number;
  healthyOfferings: number;
  degradedOfferings: number;
}

export interface DegradedProviderSummary {
  providerSlug: ProviderSlug;
  displayName: string;
  avgUptime7d: number;
  probedCount: number;
  rateLimitReports24h: number;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Aggregates live canary probe telemetry (7d uptime, median TTFT, median tok/s,
 * and 24h 429 pressure) across all distinct provider endpoints in the catalog.
 */
export function computeProviderHealthSummaries(
  models: LeaderboardModel[]
): ProviderHealthSummary[] {
  const providersConfig = getProvidersConfig();
  const seenKeys = new Set<string>();
  const buckets = new Map<ProviderSlug, ProviderOffering[]>();

  for (const model of models) {
    for (const offering of model.providers) {
      const key = `${offering.provider_slug}:${offering.provider_model_id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const list = buckets.get(offering.provider_slug) ?? [];
      list.push(offering);
      buckets.set(offering.provider_slug, list);
    }
  }

  const summaries: ProviderHealthSummary[] = [];

  for (const slug of Object.keys(providersConfig) as ProviderSlug[]) {
    const cfg = providersConfig[slug];
    const offerings = buckets.get(slug) ?? [];
    if (offerings.length === 0 && cfg.access_mode === 'harness_only') {
      continue;
    }

    const uptimes: number[] = [];
    const ttfts: number[] = [];
    const tpsList: number[] = [];
    let rateLimitReports24h = 0;
    let healthyOfferings = 0;
    let degradedOfferings = 0;

    for (const o of offerings) {
      if (typeof o.uptime_7d === 'number' && Number.isFinite(o.uptime_7d)) {
        uptimes.push(o.uptime_7d);
        if (o.uptime_7d >= 80) healthyOfferings += 1;
        else degradedOfferings += 1;
      }
      if (typeof o.ttft_ms === 'number' && Number.isFinite(o.ttft_ms) && o.ttft_ms > 0) {
        ttfts.push(o.ttft_ms);
      }
      if (
        typeof o.tokens_per_sec === 'number' &&
        Number.isFinite(o.tokens_per_sec) &&
        o.tokens_per_sec > 0
      ) {
        tpsList.push(o.tokens_per_sec);
      }
      rateLimitReports24h += o.rate_limit_reports_24h ?? 0;
    }

    const probedCount = uptimes.length;
    const unprobedCount = offerings.length - probedCount;
    const avgUptime7d =
      probedCount > 0
        ? Math.round((uptimes.reduce((acc, v) => acc + v, 0) / probedCount) * 10) / 10
        : null;
    const medTtft = computeMedian(ttfts);
    const medTps = computeMedian(tpsList);

    summaries.push({
      providerSlug: slug,
      displayName: cfg.display_name,
      totalOfferings: offerings.length,
      probedCount,
      unprobedCount,
      avgUptime7d,
      medianTtftMs: medTtft !== null ? Math.round(medTtft) : null,
      medianTokensPerSec: medTps !== null ? Math.round(medTps * 10) / 10 : null,
      rateLimitReports24h,
      healthyOfferings,
      degradedOfferings,
    });
  }

  return summaries.sort((a, b) => {
    const aHas = a.probedCount > 0 ? 1 : 0;
    const bHas = b.probedCount > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;
    if ((b.avgUptime7d ?? -1) !== (a.avgUptime7d ?? -1)) {
      return (b.avgUptime7d ?? -1) - (a.avgUptime7d ?? -1);
    }
    return a.displayName.localeCompare(b.displayName);
  });
}

/**
 * Identifies providers whose probed 7-day uptime average has fallen below `thresholdPct`.
 */
export function detectDegradedProviders(
  summaries: ProviderHealthSummary[],
  thresholdPct: number = 80,
  minProbed: number = 2
): DegradedProviderSummary[] {
  const degraded: DegradedProviderSummary[] = [];
  for (const s of summaries) {
    if (s.probedCount >= minProbed && s.avgUptime7d !== null && s.avgUptime7d < thresholdPct) {
      degraded.push({
        providerSlug: s.providerSlug,
        displayName: s.displayName,
        avgUptime7d: s.avgUptime7d,
        probedCount: s.probedCount,
        rateLimitReports24h: s.rateLimitReports24h,
      });
    }
  }
  return degraded;
}
