import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Radio, ShieldCheck, Sparkles, Terminal, Trophy } from 'lucide-react';
import { JsonLd } from '@/components/JsonLd';
import { SponsorSlot } from '@/components/SponsorSlot';
import { LeaderboardClient } from '@/components/leaderboard/LeaderboardClient';
import { getLeaderboardData, TASK_DEFINITIONS } from '@/lib/data/queries';
import { formatRelativeTime } from '@/lib/format';
import { sortProviderOfferings } from '@/lib/providers/limits';
import { getProvidersConfig } from '@/lib/providers/types';
import { getSiteUrl, pulseDestination } from '@/lib/site';
import { pageMetadata } from '@/lib/seo';
import type { LeaderboardModel, ProviderOffering } from '@/lib/supabase/types';

export const revalidate = 3600;

const homeTitle = 'Free AI Models, Inference APIs & Agent Benchmarks';
const homeDescription = 'Discover free AI models, compare inference APIs, explore provider limits and access evidence-based coding agent research with FreeBench.';

export const metadata: Metadata = {
  ...pageMetadata('/', homeTitle, homeDescription),
  title: { absolute: `${homeTitle} | FreeBench` },
  alternates: {
    canonical: `${getSiteUrl()}/`,
    types: { 'application/rss+xml': `${getSiteUrl()}/feed.xml` },
  },
};

function pickBestAlwaysFreeProvider(model: LeaderboardModel): ProviderOffering | undefined {
  const sorted = sortProviderOfferings(model.providers);
  return sorted.find((p) => p.tier_type === 'always_free') ?? sorted[0];
}

function sortedZeroTrainingProvider(model: LeaderboardModel): ProviderOffering | undefined {
  const sorted = sortProviderOfferings(model.providers);
  return (
    sorted.find((p) => p.tier_type === 'always_free' && !p.trains_on_data) ??
    sorted.find((p) => !p.trains_on_data) ??
    sorted[0]
  );
}

export default async function HomePage() {
  const { models, latestSync, recentPulse, isDemoData } = await getLeaderboardData();
  const providersConfig = getProvidersConfig();
  const providerCount = Object.keys(providersConfig).length;

  const alwaysFreeRanked = [...models]
    .filter((m) => m.providers.some((p) => p.tier_type === 'always_free'))
    .sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
  const topOverall = alwaysFreeRanked[0] ?? models[0];
  const topOverallProvider = topOverall ? pickBestAlwaysFreeProvider(topOverall) : undefined;

  const agenticRanked = [...models]
    .filter(
      (m) =>
        m.agentic_coding_score !== null &&
        m.providers.some((p) => p.tier_type === 'always_free')
    )
    .sort((a, b) => (b.agentic_coding_score ?? 0) - (a.agentic_coding_score ?? 0));
  const topAgentic =
    agenticRanked.find((m) => m.benchmark_coverage >= 2) ?? agenticRanked[0];
  const topAgenticProvider = topAgentic ? pickBestAlwaysFreeProvider(topAgentic) : undefined;

  const zeroTrainingRanked = [...models]
    .filter((m) => m.providers.some((p) => p.tier_type === 'always_free' && !p.trains_on_data))
    .sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
  const topZeroTraining = zeroTrainingRanked[0];
  const topZeroTrainingProvider = topZeroTraining
    ? sortedZeroTrainingProvider(topZeroTraining)
    : undefined;

  const topVerified =
    alwaysFreeRanked.find((m) => m.benchmark_coverage >= 2) ?? alwaysFreeRanked[0];
  const topVerifiedProvider = topVerified ? pickBestAlwaysFreeProvider(topVerified) : undefined;

  const latestPulseItem = recentPulse[0];
  const modelIds = new Set(models.map((model) => model.canonical_id));
  const catalogTime = latestSync?.completed_at ?? latestSync?.started_at;
  const catalogLabel = isDemoData ? 'Seed snapshot'
    : latestSync?.status === 'success' ? 'Catalog sync'
    : latestSync ? `Catalog sync (${latestSync.status})` : 'Catalog sync unavailable';
  const siteUrl = getSiteUrl();

  const websiteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'FreeBench',
    url: `${siteUrl}/`,
    description: homeDescription,
  };

  return (
    <div className="space-y-4">
      <JsonLd data={websiteJsonLd} />

      {/* Compact Above-the-Fold Hero */}
      <section className="space-y-3 rounded-xl border border-zinc-800 bg-gradient-to-br from-zinc-900/90 via-zinc-950 to-zinc-950 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 font-mono text-[11px] text-emerald-300">
            <Sparkles className="h-3 w-3" />
            <span>
              {catalogLabel}{catalogTime ? <> · <time dateTime={catalogTime}>{catalogTime.slice(0, 10)} UTC</time></> : null}{' '}
              · {providerCount} Providers · 3 Benchmarks
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TASK_DEFINITIONS.slice(0, 5).map((task) => (
              <Link
                key={task.slug}
                href={`/best/${task.slug}`}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-0.5 text-[11px] text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
              >
                <span>{task.shortLabel}</span>
                <ArrowRight className="h-2.5 w-2.5 opacity-60" />
              </Link>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3 lg:items-center">
          <div className="space-y-1 lg:col-span-2">
            <h1 className="text-xl font-bold tracking-tight text-zinc-50 sm:text-2xl">
              Free AI Models, APIs and Agent Research
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Compare listed free-tier APIs, quota terms, and independent benchmarks. Endpoint probes and FreeBench agent evaluations provide separate evidence where available.
            </p>
            <nav aria-label="Catalog and research" className="flex flex-wrap gap-x-4 gap-y-2 py-2 text-xs text-emerald-300">
              <Link href="/models" className="hover:underline">Model catalog</Link>
              <Link href="/providers" className="hover:underline">Compare API providers</Link>
              <Link href="/guides" className="hover:underline">Coding setup guides</Link>
              <Link href="/benchmarks" className="hover:underline">Benchmark methodology</Link>
              <Link href="/research" className="hover:underline">Availability research</Link>
            </nav>
            <div className="pt-1">
              <Link
                href="/proxy"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-medium text-emerald-300 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/15"
              >
                <span>Set up local failover for rate limits</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>

          {/* 10-Second Instant Answer Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            {topOverall ? (
              <Link
                href={`/models/${encodeURIComponent(topOverall.canonical_id)}`}
                className="rounded-lg border border-zinc-800 bg-zinc-900/75 p-3 transition-colors hover:border-emerald-500/50"
              >
                <div className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                  <Trophy className="h-3 w-3" />
                  <span>#1 Overall Score</span>
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
                  {topOverall.display_name}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                  {topOverall.freebench_score?.toFixed(1) ?? '—'} ·{' '}
                  {topOverallProvider
                    ? providersConfig[topOverallProvider.provider_slug].display_name.replace(
                        ' (Free)',
                        ''
                      )
                    : 'Live'}
                </div>
              </Link>
            ) : null}

            {topAgentic ? (
              <Link
                href={`/models/${encodeURIComponent(topAgentic.canonical_id)}`}
                className="rounded-lg border border-zinc-800 bg-zinc-900/75 p-3 transition-colors hover:border-cyan-500/50"
              >
                <div className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-cyan-400">
                  <Terminal className="h-3 w-3" />
                  <span>#1 Agentic Code</span>
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
                  {topAgentic.display_name}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                  {topAgentic.agentic_coding_score?.toFixed(1) ?? '—'} ·{' '}
                  {topAgenticProvider
                    ? providersConfig[topAgenticProvider.provider_slug].display_name.replace(
                        ' (Free)',
                        ''
                      )
                    : 'Live'}
                </div>
              </Link>
            ) : null}

            {topZeroTraining ? (
              <Link
                href={`/models/${encodeURIComponent(topZeroTraining.canonical_id)}`}
                className="rounded-lg border border-zinc-800 bg-zinc-900/75 p-3 transition-colors hover:border-emerald-500/50"
              >
                <div className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  <span>#1 Zero-Training</span>
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
                  {topZeroTraining.display_name}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                  {topZeroTraining.freebench_score?.toFixed(1) ?? 'Unranked'} ·{' '}
                  {topZeroTrainingProvider
                    ? providersConfig[topZeroTrainingProvider.provider_slug].display_name.replace(
                        ' (Free)',
                        ''
                      )
                    : 'Live'}
                </div>
              </Link>
            ) : null}

            {topVerified ? (
              <Link
                href={`/models/${encodeURIComponent(topVerified.canonical_id)}`}
                className="rounded-lg border border-zinc-800 bg-zinc-900/75 p-3 transition-colors hover:border-violet-500/50"
              >
                <div className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-violet-400">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>Free Model With Benchmark Coverage</span>
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
                  {topVerified.display_name}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                  {topVerified.freebench_score?.toFixed(1) ?? '—'} ·{' '}
                  {topVerifiedProvider
                    ? providersConfig[topVerifiedProvider.provider_slug].display_name.replace(
                        ' (Free)',
                        ''
                      )
                    : 'Live'}
                </div>
              </Link>
            ) : null}
          </div>
        </div>

        {/* Slim 1-line radar teaser */}
        {latestPulseItem ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2 text-xs">
            <a
              href={pulseDestination(latestPulseItem.url, modelIds)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-2 text-zinc-300 hover:text-emerald-300"
            >
              <Radio className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="shrink-0 font-mono text-[11px] text-emerald-400">
                [{latestPulseItem.source_name}]
              </span>
              <span className="truncate">{latestPulseItem.title}</span>
            </a>
            <Link
              href="/pulse"
              className="shrink-0 font-mono text-[11px] text-zinc-400 hover:text-emerald-300"
            >
              Pulse & X watchlist →
            </Link>
          </div>
        ) : null}
      </section>

      <SponsorSlot />

      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/40" />
        }
      >
        <LeaderboardClient models={models} />
      </Suspense>

      {/* Full Model Pulse & Agent Radar Grid below the leaderboard */}
      {recentPulse.length > 0 ? (
        <section
          aria-label="Live Model Pulse"
          className="rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-3"
        >
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-zinc-200">
              <Radio className="h-3.5 w-3.5 text-emerald-400" />
              <span>Model Pulse & Agent Radar</span>
            </div>
            <Link
              href="/pulse"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400 hover:text-emerald-300"
            >
              <span>All updates & X watchlist</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-4">
            {recentPulse.slice(0, 4).map((item) => (
              <a
                key={item.url}
                href={pulseDestination(item.url, modelIds)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-2.5 transition-colors hover:border-zinc-700"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-zinc-400">
                  <span className="truncate text-emerald-400">{item.source_name}</span>
                  <span>{formatRelativeTime(item.published_at)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs font-medium text-zinc-200">{item.title}</p>
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
