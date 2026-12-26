import { describe, expect, it } from 'vitest';
import snapshot from '@/data/seed-snapshot.json';
import { filterCatalog } from '@/lib/portfolio/catalog';
import type { LeaderboardModel } from '@/lib/supabase/types';

const models = snapshot.models as LeaderboardModel[];
const defaults = { query: '', provider: '', tier: '', task: 'All tasks' as const, sort: 'score' as const };

describe('portfolio model catalog filters', () => {
  it('returns the full catalog ordered by score and trims search input', () => {
    expect(filterCatalog(models, defaults)).toHaveLength(16);
    const results = filterCatalog(models, { ...defaults, query: '  Llama  ' });
    expect(results.map((model) => model.canonical_id)).toEqual(['llama-4-maverick', 'llama-3.3-70b-instruct']);
  });

  it('requires a matching provider offer and tier on the same model', () => {
    const results = filterCatalog(models, { ...defaults, provider: 'google', tier: 'recurring' });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((model) => model.providers.some((offer) => offer.provider_slug === 'google' && offer.tier_type === 'always_free'))).toBe(true);
  });

  it('filters capabilities without treating unknown vision as supported', () => {
    const results = filterCatalog(models, { ...defaults, task: 'Vision' });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((model) => model.supports_vision === true)).toBe(true);
  });

  it('sorts by model name when requested', () => {
    const results = filterCatalog(models, { ...defaults, sort: 'name' });
    expect(results.map((model) => model.display_name)).toEqual(results.map((model) => model.display_name).toSorted((a, b) => a.localeCompare(b)));
  });
});
