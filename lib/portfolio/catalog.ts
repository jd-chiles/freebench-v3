import type { LeaderboardModel } from '@/lib/supabase/types';

export type CatalogTask = 'All tasks' | 'Chat' | 'Coding' | 'Reasoning' | 'Writing' | 'Vision';
export type CatalogSort = 'score' | 'name';

export interface CatalogFilters {
  query: string;
  provider: string;
  tier: string;
  task: CatalogTask;
  sort: CatalogSort;
}

export function filterCatalog(models: readonly LeaderboardModel[], filters: CatalogFilters): LeaderboardModel[] {
  const query = filters.query.trim().toLowerCase();
  return models.filter((model) => {
    const matchesQuery = !query || `${model.display_name} ${model.family ?? ''} ${model.canonical_id}`.toLowerCase().includes(query);
    const offerings = filters.provider ? model.providers.filter((item) => item.provider_slug === filters.provider) : model.providers;
    const matchesTask = filters.task === 'All tasks' || filters.task === 'Chat' || (filters.task === 'Vision' ? model.supports_vision === true : filters.task === 'Coding' ? model.livebench_coding !== null : filters.task === 'Reasoning' ? model.livebench_reasoning !== null : model.livebench_if !== null);
    const matchesTier = !filters.tier || offerings.some((item) => filters.tier === 'recurring' ? item.tier_type === 'always_free' : item.tier_type === 'trial_credit');
    return matchesQuery && matchesTask && offerings.length > 0 && matchesTier;
  }).sort((a, b) => filters.sort === 'name' ? a.display_name.localeCompare(b.display_name) : (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
}
