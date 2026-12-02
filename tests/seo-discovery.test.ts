import { describe, expect, it, vi } from 'vitest';
import { metadata as home } from '@/app/page';
import { metadata as compare } from '@/app/compare/page';
import { generateMetadata as taskMetadata } from '@/app/best/[task]/page';
import { generateMetadata as modelMetadata } from '@/app/models/[canonicalId]/page';
import sitemap from '@/app/sitemap';
import { generateMetadata as monthlyMetadata } from '@/app/research/monthly-inference-report/page';
import robots from '@/app/robots';
import { getLeaderboardData } from '@/lib/data/queries';
import { getSiteUrl, pulseDestination } from '@/lib/site';
import nextConfig from '../next.config';

vi.mock('@/lib/research/observations', () => ({
  getLatestMonthlyReport: async () => null,
}));

describe('public discovery', () => {
  it('permanently redirects equivalent historical landing pages and only lists the destinations', async () => {
    const redirects = await nextConfig.redirects?.();
    const urls = new Set((await sitemap()).map((entry) => entry.url));
    const expected = {
      '/offers': '/providers',
      '/free': '/best/always-free',
      '/workloads/coding-agent': '/best/agentic-coding',
      '/workloads/zero-budget': '/best/always-free',
      '/workloads/research': '/best/long-context',
      '/workloads/tool-pipeline': '/best/tool-calling',
    };

    for (const [source, destination] of Object.entries(expected)) {
      expect(redirects).toContainEqual({ source, destination, permanent: true });
      expect(urls.has(getSiteUrl() + source)).toBe(false);
      expect(urls.has(getSiteUrl() + destination)).toBe(true);
    }
  });

  it('resolves historical model links without changing external sources', () => {
    const known = new Set(['owner/model']);
    const origin = getSiteUrl();
    expect(pulseDestination(`${origin}/models/owner%2Fmodel`, known)).toBe(`${origin}/models/owner%2Fmodel`);
    expect(pulseDestination(`${origin}/models/retired`, known)).toBe(`${origin}/changelog`);
    expect(pulseDestination('https://example.com/models/retired', known)).toBe('https://example.com/models/retired');
  });
  it('declares independent canonicals for home, comparisons and tasks', async () => {
    const coding = await taskMetadata({ params: Promise.resolve({ task: 'coding' }) });
    expect(home.alternates?.canonical).toBe(`${getSiteUrl()}/`);
    expect(compare.alternates?.canonical).toBe(`${getSiteUrl()}/compare`);
    expect(coding.alternates?.canonical).toBe(`${getSiteUrl()}/best/coding`);
    expect(coding.openGraph?.url).toBe(coding.alternates?.canonical);
  });

  it('lists canonical hubs with no fabricated lastmod timestamps', async () => {
    const entries = await sitemap();
    const origin = getSiteUrl();
    expect(robots().sitemap).toBe(`${origin}/sitemap.xml`);
    const urls = entries.map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toEqual(expect.arrayContaining(
      ['/models', '/providers', '/guides', '/benchmarks', '/research'].map((path) => origin + path),
    ));
    expect(urls).not.toContain(`${origin}/social`);
    expect(urls).toContain(`${origin}/research/monthly-inference-report/2026-11`);
    expect(urls).not.toContain(`${origin}/research/monthly-inference-report`);
    expect(entries.find((entry) => entry.url === `${origin}/compare`)?.lastModified).toBeUndefined();
  });

  it('uses the exact encoded catalog ID for a model canonical', async () => {
    const { models } = await getLeaderboardData();
    const first = models[0];
    expect(first).toBeDefined();
    if (!first) return;
    const metadata = await modelMetadata({ params: Promise.resolve({ canonicalId: first.canonical_id }) });
    expect(metadata.alternates?.canonical).toBe(`${getSiteUrl()}/models/${encodeURIComponent(first.canonical_id)}`);
  });

  it('consolidates the rolling report into the stored edition when live observations are unavailable', async () => {
    const metadata = await monthlyMetadata();
    expect(metadata.alternates?.canonical).toBe(`${getSiteUrl()}/research/monthly-inference-report/2026-11`);
  });
});
