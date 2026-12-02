import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { UnmappedQueue } from '@/components/status/UnmappedQueue';
import { getLeaderboardData, getStatusPageData } from '@/lib/data/queries';
import { formatRelativeTime } from '@/lib/format';
import { computeProviderHealthSummaries } from '@/lib/probes/health-summary';
import { isAuthExpiredError } from '@/lib/providers/http';
import { getProvidersConfig } from '@/lib/providers/types';
import type { ProviderSlug } from '@/lib/supabase/types';

export const revalidate = 21600;

export const metadata: Metadata = pageMetadata(
  '/status',
  'Sync Health & Unmapped Entities Queue',
  'Live operational status of FreeBench hourly provider pollers, benchmark ingestors, sync run history, and unmapped model ID queue.',
);

export default async function StatusPage() {
  const [{ syncRuns, unmappedEntities, providerModelCounts, isDemoData }, { models }] =
    await Promise.all([getStatusPageData(), getLeaderboardData()]);
  const healthSummaries = computeProviderHealthSummaries(models);
  const providersConfig = getProvidersConfig();
  const providerSlugs = Object.keys(providersConfig) as ProviderSlug[];
  const latestRun = syncRuns[0] ?? null;

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Sync Health & Ingestion Pipeline
          </h1>
          <p className="text-sm text-zinc-400">
            Scheduled hourly sync runs: failed providers retain last-known-good availability
            and log diagnostics below.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/social"
            className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-300 hover:border-emerald-400/50"
          >
            Social Drafts →
          </Link>
          {isDemoData ? (
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-xs text-amber-300">
              Seed Snapshot Mode
            </span>
          ) : null}
        </div>
      </section>

      {/* Provider Health Grid */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-100">
          Provider Catalog Status ({providerSlugs.length})
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {providerSlugs.map((slug) => {
            const cfg = providersConfig[slug];
            const count = providerModelCounts[slug] ?? 0;
            const latestError = latestRun?.error_log.find((e) => e.provider === slug)?.error;
            const isKeyExpired = isAuthExpiredError(latestError);

            return (
              <Link
                key={slug}
                href={`/providers/${slug}`}
                className={`rounded-xl border p-4 transition-colors ${
                  isKeyExpired
                    ? 'border-rose-500/40 bg-rose-950/20 hover:border-rose-400/60'
                    : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-semibold text-zinc-100">
                      {cfg.display_name}
                    </span>
                    {isKeyExpired ? (
                      <span className="shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                        KEY EXPIRED
                      </span>
                    ) : null}
                  </div>
                  {latestError ? (
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 ${
                        isKeyExpired ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                </div>
                <div className="mt-2 font-mono text-xs text-zinc-300">
                  {count} active free model{count === 1 ? '' : 's'}
                </div>
                <div className="mt-1 font-mono text-[11px] text-zinc-500">
                  {cfg.rpm_limit} · {cfg.rpd_limit}
                </div>
                {latestError ? (
                  <p
                    className={`mt-2 line-clamp-2 font-mono text-[11px] ${
                      isKeyExpired ? 'text-rose-300' : 'text-amber-300'
                    }`}
                  >
                    {latestError}
                  </p>
                ) : null}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Live Provider Health & Latency Matrix */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-zinc-100">
            Live Provider Health &amp; Latency Matrix
          </h2>
          <span className="font-mono text-[11px] text-zinc-400">
            Rolling 7d canary probe telemetry across direct API endpoints
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/70 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">7d Uptime</th>
                <th className="px-4 py-3">Median TTFT</th>
                <th className="px-4 py-3">Median tok/s</th>
                <th className="px-4 py-3">Probed / Unprobed</th>
                <th className="px-4 py-3">24h 429s</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {healthSummaries.map((row) => {
                const uptimeClass =
                  row.avgUptime7d === null
                    ? 'border-zinc-800 bg-zinc-950 text-zinc-400'
                    : row.avgUptime7d >= 95
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : row.avgUptime7d >= 80
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                        : 'border-rose-500/35 bg-rose-500/10 text-rose-300';

                return (
                  <tr key={row.providerSlug}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/providers/${row.providerSlug}`}
                        className="font-mono text-xs font-semibold text-zinc-100 hover:text-emerald-300"
                      >
                        {row.displayName}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] ${uptimeClass}`}
                      >
                        {row.avgUptime7d !== null ? `${row.avgUptime7d.toFixed(1)}%` : 'Unprobed'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                      {row.medianTtftMs !== null ? `${row.medianTtftMs}ms` : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                      {row.medianTokensPerSec !== null ? `${row.medianTokensPerSec.toFixed(1)} tok/s` : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                      {row.probedCount} / {row.unprobedCount}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                      {row.rateLimitReports24h > 0 ? (
                        <span className="text-amber-300">{row.rateLimitReports24h}</span>
                      ) : (
                        '0'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Sync Runs */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-100">Recent Sync Runs</h2>
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
          <table className="w-full min-w-[700px] border-collapse text-left">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/70 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Started</th>
                <th className="px-4 py-3">Providers OK / Err</th>
                <th className="px-4 py-3">Active Offerings</th>
                <th className="px-4 py-3">Benchmarks</th>
                <th className="px-4 py-3">Notes / Errors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {syncRuns.map((run) => (
                <tr key={run.id}>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] ${
                        run.status === 'success'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : run.status === 'partial'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      <span>{run.status}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                    {formatRelativeTime(run.started_at)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                    {run.providers_succeeded} / {run.providers_failed}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                    {run.models_active}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                    {run.benchmarks_updated}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-zinc-400">
                    {run.error_log.length === 0
                      ? 'Clean run'
                      : run.error_log
                          .map((e) => `${e.provider ?? e.source ?? 'sync'}: ${e.error}`)
                          .join(' | ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <UnmappedQueue entities={unmappedEntities} />
    </div>
  );
}
