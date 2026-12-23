import Link from 'next/link';
import { Activity, FileText, FlaskConical, SearchCheck } from 'lucide-react';
import { ResearchArchive } from '@/components/research/ResearchArchive';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { formatScore } from '@/lib/format';
import { pageMetadata } from '@/lib/seo';
import { getMonthlyEditions, monthFormat, monthlyEditionPath } from '@/lib/research/monthly-editions';
import { PageIntro } from '@/components/research/PageIntro';

export const revalidate = 3600;
export const metadata = pageMetadata(
  '/research',
  'Free AI Inference Research & Data',
  'Read FreeBench research on free LLM API availability, benchmark evidence, and model catalog changes.',
);

const research = [
  { href: '/research/benchmark-evidence', title: 'Benchmark evidence snapshot', description: 'Inspect dated source category results, model-match coverage, and downloadable evidence.', kind: 'Dataset' },
  { href: '/research/free-llm-availability', title: 'Free LLM API availability', description: 'Compare endpoint probes, HTTP 429s, and latency measurements, with downloadable observations.', kind: 'Availability' },
  { href: '/research/monthly-inference-report', title: 'State of Free AI Inference', description: 'Review provider catalog additions, removals, quota changes, and observation coverage.', kind: 'Report' },
  { href: '/benchmarks', title: 'Benchmark methodology and results', description: 'See independent benchmark evidence and qualified FreeBench endpoint evaluations.', kind: 'Methodology' },
] as const;

export default async function ResearchPage() {
  const { models } = await getLeaderboardData();
  const providers = getProvidersConfig();
  const probeStats = new Map<string, { total: number; passing: number }>();
  for (const offering of models.flatMap((model) => model.providers)) {
    if (!offering.last_probe_at) continue;
    const stats = probeStats.get(offering.provider_slug) ?? { total: 0, passing: 0 };
    stats.total += 1;
    if (offering.last_probe_ok === true) stats.passing += 1;
    probeStats.set(offering.provider_slug, stats);
  }
  const probedProviders = probeStats.size;
  const operationalProviders = [...probeStats.values()].filter(({ total, passing }) => total > 0 && passing === total).length;
  const measured = models.filter((model) => model.benchmark_coverage > 0);
  const latest = models.map((model) => model.updated_at).filter(Boolean).sort().at(-1) ?? null;
  const leaders = [...models].filter((model) => model.freebench_score !== null).sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1)).slice(0, 4);
  const archiveEntries = [
    ...research.map((entry) => ({ href: entry.href, title: entry.title, summary: entry.description, kind: entry.kind })),
    ...getMonthlyEditions().map(({ edition, start }) => ({ href: monthlyEditionPath(edition), title: `State of Free AI Inference for ${monthFormat.format(Date.parse(start))}`, summary: `Published monthly report · ${start}`, kind: 'Monthly report' })),
  ];

  return (
    <article className="space-y-3">
      <PageIntro title="Research on free AI" description="Reports, analyses, and data updates on the free AI ecosystem — models, providers, usage, and trends." />

      <section className="grid gap-2 min-[480px]:grid-cols-3" aria-label="Latest FreeBench research">
        <Link href="/research/monthly-inference-report" className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-3 shadow-sm transition hover:border-emerald-600">
          <span className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-wide text-amber-800"><FileText aria-hidden="true" className="h-3.5 w-3.5" /> Featured report</span>
          <h2 className="mt-2 text-[12px] font-extrabold text-zinc-50">The state of free AI APIs</h2>
          <p className="mt-1 text-[9px] leading-3 text-zinc-400">Model quality, free tier changes, and key trends across providers.</p>
        </Link>
        <Link href="/research/free-llm-availability" className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-3 shadow-sm transition hover:border-emerald-600">
          <span className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-wide text-emerald-800"><Activity aria-hidden="true" className="h-3.5 w-3.5" /> Availability snapshot</span>
          <h2 className="mt-2 text-[11px] font-extrabold text-zinc-50">{operationalProviders} providers operational</h2>
          <p className="mt-1 text-[9px] leading-3 text-zinc-400">{probedProviders} of {Object.keys(providers).length} have probe evidence.</p>
        </Link>
        <Link href="/research/benchmark-evidence" className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-3 shadow-sm transition hover:border-emerald-600">
          <span className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-wide text-cyan-800"><FlaskConical aria-hidden="true" className="h-3.5 w-3.5" /> Latest evidence</span>
          <h2 className="mt-2 text-[11px] font-extrabold text-zinc-50">{measured.length} models with results</h2>
          <p className="mt-1 text-[9px] leading-3 text-zinc-400">{latest ? `Evidence updated ${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(latest))}.` : 'No catalog evidence date is available.'}</p>
        </Link>
      </section>

      <section className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-3 shadow-sm" aria-labelledby="current-model-evidence">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="current-model-evidence" className="text-[14px] font-extrabold text-zinc-50">Current model performance evidence</h2><Link href="/benchmarks" className="text-[10px] font-semibold text-emerald-700 hover:underline">Independent sources · methodology →</Link></div>
        <p className="mt-1 text-[9px] text-zinc-500">Current composite scores; each value keeps its own benchmark evidence and date.</p>
        {leaders.length ? <ol className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">{leaders.map((model, index) => <li key={model.canonical_id} className="grid grid-cols-[minmax(78px,1fr)_2fr_30px] items-center gap-2 text-[9px]"><Link href={`/models/${encodeURIComponent(model.canonical_id)}`} className="truncate font-semibold text-zinc-200 hover:text-emerald-700 hover:underline">{model.display_name}</Link><span className="h-1.5 overflow-hidden rounded-full bg-zinc-200"><span className={`block h-full rounded-full ${index === 0 ? 'bg-emerald-700' : 'bg-cyan-600'}`} style={{ width: `${Math.max(0, Math.min(100, model.freebench_score ?? 0))}%` }} /></span><strong className="text-right tabular-nums text-zinc-50">{formatScore(model.freebench_score)}</strong></li>)}</ol> : <p className="mt-3 text-sm text-zinc-500">No composite benchmark scores are available in this snapshot.</p>}
      </section>

      <ResearchArchive entries={archiveEntries} />
      <p className="px-1 text-[10px] text-zinc-500"><SearchCheck aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 text-emerald-700" />Research pages document source, date, coverage, and data downloads where available.</p>
    </article>
  );
}
