import Link from 'next/link';
import { CopyButton } from '@/components/CopyButton';
import { ScoreBar } from '@/components/ScoreBar';
import { formatContextWindow, formatScore } from '@/lib/format';
import type { LeaderboardModel, ProviderSlug } from '@/lib/supabase/types';
import { CatalogObservation, ObservationTime } from '../ObservationTime';

export function ProviderModelTable({
  models,
  slug,
  isDemoData,
}: {
  readonly models: readonly LeaderboardModel[];
  readonly slug: ProviderSlug;
  readonly isDemoData: boolean;
}) {
  const listings = models.flatMap((model) => model.providers
    .filter((offering) => offering.provider_slug === slug)
    .map((offering) => ({ model, offering })));

  return (
    <section aria-labelledby="provider-models" className="space-y-3">
      <h2 id="provider-models" className="text-base font-semibold text-zinc-100">Free model listings</h2>
      <p className="text-xs leading-5 text-zinc-400">
        The catalog timestamp records when FreeBench saw the exact listing. The separately dated probe checks a basic
        inference request. Tool support is provider-declared, and benchmark scores describe the model.
      </p>
      {listings.length === 0 ? (
        <p className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm text-zinc-300">
          No active listings appear in this catalog. <Link href="/providers" className="text-emerald-300 underline">Compare other providers</Link>.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40" role="region" aria-labelledby="provider-models" tabIndex={0}>
          <table className="w-full min-w-[920px] border-collapse text-left">
            <caption className="sr-only">Model IDs, benchmarks, context windows and availability observations</caption>
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/70 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                <th scope="col" className="px-4 py-3">#</th>
                <th scope="col" className="px-4 py-3">Model</th>
                <th scope="col" className="px-4 py-3">Provider model ID</th>
                <th scope="col" className="px-4 py-3">Composite</th>
                <th scope="col" className="px-4 py-3">Agentic</th>
                <th scope="col" className="px-4 py-3">LiveBench coding</th>
                <th scope="col" className="px-4 py-3">Context</th>
                <th scope="col" className="px-4 py-3">FreeBench evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {listings.map(({ model, offering }, index) => (
                <tr key={offering.provider_model_id} className="hover:bg-zinc-900/80">
                  <td className="px-4 py-3 font-mono text-xs text-zinc-500">{index + 1}</td>
                  <th scope="row" className="px-4 py-3">
                    <Link href={`/models/${encodeURIComponent(model.canonical_id)}`} className="text-sm font-semibold text-zinc-100 hover:text-emerald-400">
                      {model.display_name}
                    </Link>
                  </th>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                    <div className="flex items-center gap-2">
                      <span className="break-all">{offering.provider_model_id}</span>
                      <CopyButton text={offering.provider_model_id} />
                    </div>
                    <span className="text-zinc-400">{offering.supports_tools === null ? 'Tool support unknown' : offering.supports_tools ? 'Tools declared' : 'No declared tool support'}</span>
                  </td>
                  <td className="px-4 py-3"><ScoreBar value={model.freebench_score} accent="emerald" /></td>
                  <td className="px-4 py-3"><ScoreBar value={model.agentic_coding_score} accent="cyan" /></td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-300">{formatScore(model.livebench_coding)}</td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-300">{formatContextWindow(offering.context_window ?? model.context_window)}</td>
                  <td className="min-w-44 space-y-1 px-4 py-3 text-xs text-zinc-300">
                    <span className="block">
                      <span className="text-zinc-400">Catalog </span>
                      <CatalogObservation timestamp={offering.last_checked_at} isDemoData={isDemoData} />
                    </span>
                    <span className="block">
                      <span className="text-zinc-400">Probe </span>
                      {offering.last_probe_at && typeof offering.last_probe_ok === 'boolean' ? (
                        <>{offering.last_probe_ok ? 'Passed' : 'Failed'} · <ObservationTime timestamp={offering.last_probe_at} /></>
                      ) : 'No recorded outcome'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
