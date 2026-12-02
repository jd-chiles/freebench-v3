const DAY_MS = 24 * 60 * 60 * 1000;

export function getPreviousUtcMonth(now: Date) {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  return {
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    days: (end - start) / DAY_MS,
  };
}

type ProbeSample = {
  readonly provider_slug: string;
  readonly provider_model_id: string;
  readonly ok: boolean;
  readonly http_status: number | null;
  readonly probed_at: string;
};

export function summarizeProbeSamples(rows: readonly ProbeSample[]) {
  const providers = new Map<string, {
    endpoints: Set<string>;
    samples: number;
    successes: number;
    rateLimits: number;
    lastObservedAt: string;
  }>();
  for (const row of rows) {
    const summary = providers.get(row.provider_slug) ?? {
      endpoints: new Set<string>(),
      samples: 0,
      successes: 0,
      rateLimits: 0,
      lastObservedAt: row.probed_at,
    };
    summary.endpoints.add(row.provider_model_id);
    summary.samples += 1;
    if (row.ok) summary.successes += 1;
    if (row.http_status === 429) summary.rateLimits += 1;
    if (Date.parse(row.probed_at) > Date.parse(summary.lastObservedAt)) {
      summary.lastObservedAt = row.probed_at;
    }
    providers.set(row.provider_slug, summary);
  }

  return [...providers.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([provider, summary]) => ({ ...summary, provider, endpoints: summary.endpoints.size }));
}

type SyncObservation = {
  readonly status: 'success' | 'partial' | 'failed';
  readonly completed_at: string;
  readonly providers_succeeded: number;
};

type CatalogEvent = {
  readonly event_type: 'model_added' | 'model_dropped' | 'quota_changed';
  readonly provider_slug: string;
  readonly detected_at: string;
};

export function summarizeMonthlyObservations(
  syncs: readonly SyncObservation[],
  events: readonly CatalogEvent[],
) {
  const coveredDays = new Set<string>();
  const syncTotals = { success: 0, partial: 0, failed: 0 };
  const eventTotals = { model_added: 0, model_dropped: 0, quota_changed: 0 };
  const providerTotals = new Map<string, Record<CatalogEvent['event_type'], number>>();
  let latestObservation: string | null = null;

  for (const sync of syncs) {
    syncTotals[sync.status] += 1;
    const completedAt = new Date(sync.completed_at).toISOString();
    if (sync.providers_succeeded > 0) coveredDays.add(completedAt.slice(0, 10));
    if (!latestObservation || completedAt > latestObservation) latestObservation = completedAt;
  }

  for (const event of events) {
    eventTotals[event.event_type] += 1;
    const totals = providerTotals.get(event.provider_slug) ?? {
      model_added: 0, model_dropped: 0, quota_changed: 0,
    };
    totals[event.event_type] += 1;
    providerTotals.set(event.provider_slug, totals);
    const detectedAt = new Date(event.detected_at).toISOString();
    if (!latestObservation || detectedAt > latestObservation) latestObservation = detectedAt;
  }

  return {
    coveredDays: coveredDays.size,
    syncTotals,
    eventTotals,
    providerTotals: [...providerTotals].sort(([left], [right]) => left.localeCompare(right)),
    latestObservation,
  };
}
