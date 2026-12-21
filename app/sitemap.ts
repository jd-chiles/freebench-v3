import { GUIDES, guideHref } from './guides/content';
import type { MetadataRoute } from 'next';
import { getLeaderboardData, TASK_DEFINITIONS } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { getLatestMonthlyReport } from '@/lib/research/observations';
import { getMonthlyEdition, getMonthlyEditions, MONTHLY_REPORT_PATH, monthlyEditionPath } from '@/lib/research/monthly-editions';
import { getSiteUrl } from '@/lib/site';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const [{ models }, monthlyReport] = await Promise.all([
    getLeaderboardData(),
    getLatestMonthlyReport(),
  ]);

  const paths = [
    '/', '/stack', '/proxy', '/eval', '/pulse', '/changelog', '/compare', '/status',
    '/models', '/providers', '/guides', ...GUIDES.map(guideHref),
    '/benchmarks', '/research', '/research/free-llm-availability', '/research/benchmark-evidence', '/research/benchmark-evidence/bfcl',
    ...TASK_DEFINITIONS.map(({ slug }) => `/best/${slug}`),
    ...Object.keys(getProvidersConfig()).map((slug) => `/providers/${slug}`),
    ...models.map((model) => `/models/${encodeURIComponent(model.canonical_id)}`),
    ...getMonthlyEditions().map(({ edition }) => monthlyEditionPath(edition)),
  ];
  const entries: MetadataRoute.Sitemap = paths.map((path) => ({ url: siteUrl + path }));
  if (monthlyReport && !getMonthlyEdition(monthlyReport.start.slice(0, 7))) {
    entries.push({ url: siteUrl + MONTHLY_REPORT_PATH });
  }
  return entries;
}
