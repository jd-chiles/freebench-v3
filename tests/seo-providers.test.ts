import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { generateMetadata } from '@/app/providers/[providerSlug]/page';
import ProvidersPage, { metadata } from '@/app/providers/page';
import { getProviderObservations, isProviderObservationStale } from '@/lib/seo-providers';
import { getSiteUrl } from '@/lib/site';

describe('provider page indexing', () => {
  it('uses the provider directory as its canonical and social URL', () => {
    const url = `${getSiteUrl()}/providers`;
    expect(metadata.alternates?.canonical).toBe(url);
    expect(metadata.openGraph?.url).toBe(url);
  });

  it('uses each known provider as its canonical and social URL', async () => {
    const groq = await generateMetadata({ params: Promise.resolve({ providerSlug: 'groq' }) });
    const url = `${getSiteUrl()}/providers/groq`;
    expect(groq.alternates?.canonical).toBe(url);
    expect(groq.openGraph?.url).toBe(url);
  });

  it('omits provider metadata when a slug matches an inherited property', async () => {
    const invalid = await generateMetadata({ params: Promise.resolve({ providerSlug: 'toString' }) });
    expect(invalid).toEqual({});
  });
});

describe('provider directory evidence', () => {
  it('renders official limits and observed endpoint evidence alongside the provider decision', async () => {
    vi.stubGlobal('React', React);
    try {
      const html = renderToStaticMarkup(await ProvidersPage());
      const comparison = html.match(/<section aria-labelledby="choose-free-endpoint"[^>]*>[\s\S]*?<\/section>/)?.[0];
      expect(comparison).toContain('href="/providers/openrouter"');
      expect(comparison).toContain('href="/providers/groq"');
      expect(comparison).toContain('href="https://openrouter.ai/docs/guides/routing/routers/free-router"');
      expect(comparison).toContain('href="https://console.groq.com/docs/rate-limits"');
      expect(comparison).toContain('href="/research/free-llm-availability"');
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('counts exact listings per provider and uses the latest valid catalog observation', () => {
    const observations = getProviderObservations([
      { providers: [
        { provider_slug: 'groq', provider_model_id: 'model-a', last_checked_at: '2026-11-30T06:00:00Z' },
        { provider_slug: 'openrouter', provider_model_id: 'model-a:free', last_checked_at: '2026-11-30T05:00:00Z' },
      ] },
      { providers: [
        { provider_slug: 'groq', provider_model_id: 'model-a', last_checked_at: '2026-11-30T07:00:00Z' },
        { provider_slug: 'groq', provider_model_id: 'model-b', last_checked_at: 'unknown' },
      ] },
    ]);

    expect(observations.get('groq')).toEqual({ listings: 2, lastObservedAt: '2026-11-30T07:00:00.000Z' });
    expect(observations.get('openrouter')).toEqual({ listings: 1, lastObservedAt: '2026-11-30T05:00:00.000Z' });
    expect(observations.has('nvidia')).toBe(false);
  });

  it('leaves dates unknown when all listing timestamps are invalid', () => {
    const observations = getProviderObservations([
      { providers: [{ provider_slug: 'groq', provider_model_id: 'model-a', last_checked_at: 'unknown' }] },
    ]);

    expect(observations.get('groq')).toEqual({ listings: 1, lastObservedAt: null });
  });

  it('marks observations stale after two scheduled hourly syncs are missed', () => {
    const observedAt = '2026-11-30T06:00:00Z';

    expect(isProviderObservationStale(observedAt, Date.parse('2026-11-30T07:59:59Z'))).toBe(false);
    expect(isProviderObservationStale(observedAt, Date.parse('2026-11-30T08:00:00Z'))).toBe(true);
  });
});
