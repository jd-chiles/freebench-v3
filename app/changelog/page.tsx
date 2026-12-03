import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { Rss } from 'lucide-react';
import { ChangelogClient } from '@/components/changelog/ChangelogClient';
import { getChangelogEvents, getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { getSiteUrl } from '@/lib/site';
import { buildAvailabilityEventDraft } from '@/lib/social/generator';

export const revalidate = 21600;

const providerCount = Object.keys(getProvidersConfig()).length;

export const metadata: Metadata = pageMetadata(
  '/changelog',
  'Free LLM Changelog — Newly Added, Quota Changes & Dropped Free Models',
  `Automated changelog tracking every model added to, quota-updated, or dropped from ${providerCount} free-tier LLM API providers, plus #1 leaderboard takeovers.`,
);

export default async function ChangelogPage() {
  const [{ events }, { models }] = await Promise.all([getChangelogEvents(), getLeaderboardData()]);
  const siteUrl = getSiteUrl();
  const modelById = new Map(models.map((m) => [m.canonical_id, m]));
  const topAlwaysFree = [...models]
    .filter(
      (m) =>
        typeof m.freebench_score === 'number' &&
        m.providers.some((p) => p.tier_type === 'always_free')
    )
    .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0));

  const socialDraftsByEventId: Record<number, { text: string; intentUrl: string }> = {};
  for (const evt of events) {
    const draft = buildAvailabilityEventDraft(evt, {
      siteUrl,
      model: modelById.get(evt.canonical_id),
      replacement: topAlwaysFree.find((m) => m.canonical_id !== evt.canonical_id),
    });
    socialDraftsByEventId[evt.id] = { text: draft.text, intentUrl: draft.intentUrl };
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Free LLM Radar Changelog
          </h1>
          <p className="max-w-2xl text-sm text-zinc-400">
            Automatically updated whenever a free-tier provider adds a model, shifts rate limits,
            deprecates an endpoint, or a new #1 leader emerges.
          </p>
        </div>

        <Link
          href="/feed.xml"
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-zinc-200 hover:border-emerald-500/40"
        >
          <Rss className="h-3.5 w-3.5 text-amber-400" />
          <span>Subscribe via RSS</span>
        </Link>
      </section>

      <ChangelogClient
        events={events}
        modelIds={models.map((model) => model.canonical_id)}
        socialDraftsByEventId={socialDraftsByEventId}
      />
    </div>
  );
}
