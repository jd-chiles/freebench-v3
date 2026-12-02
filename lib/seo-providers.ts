import type { ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

type ObservedOffering = Pick<ProviderOffering, 'provider_slug' | 'provider_model_id' | 'last_checked_at'>;

type ProviderObservation = {
  readonly listings: number;
  readonly lastObservedAt: string | null;
};

const MISSED_SYNC_WINDOW_MS = 2 * 60 * 60 * 1000;

export function getProviderObservations(models: readonly { readonly providers: readonly ObservedOffering[] }[]) {
  const summaries = new Map<ProviderSlug, { ids: Set<string>; lastObservedMs: number | null }>();

  for (const model of models) {
    for (const offering of model.providers) {
      const summary = summaries.get(offering.provider_slug) ?? { ids: new Set<string>(), lastObservedMs: null };
      summary.ids.add(offering.provider_model_id);
      const observedMs = Date.parse(offering.last_checked_at);
      if (Number.isFinite(observedMs) && (summary.lastObservedMs === null || observedMs > summary.lastObservedMs)) {
        summary.lastObservedMs = observedMs;
      }
      summaries.set(offering.provider_slug, summary);
    }
  }

  return new Map<ProviderSlug, ProviderObservation>(Array.from(summaries, ([slug, { ids, lastObservedMs }]) => [
    slug,
    { listings: ids.size, lastObservedAt: lastObservedMs === null ? null : new Date(lastObservedMs).toISOString() },
  ]));
}

export function isProviderObservationStale(observedAt: string, now = Date.now()): boolean {
  return now - Date.parse(observedAt) >= MISSED_SYNC_WINDOW_MS;
}
