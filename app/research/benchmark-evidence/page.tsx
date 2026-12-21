import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';
import snapshot from '@/docs/sdd/features/benchmark-evidence-shadow-sprint-2/shadow-run.json';
import { buildLiveBench2EvidenceViewRows, LIVEBENCH2_VIEW_CATEGORIES } from '@/lib/research/livebench2-evidence-view';
import { pageMetadata } from '@/lib/seo';

interface ShadowExport {
  generated_at: string;
  release: string;
  attribution: string;
  source_url: string;
  evidence: BenchmarkEvidence[];
}

const data = snapshot as ShadowExport;
const rows = buildLiveBench2EvidenceViewRows(data.evidence);
const matchedCount = rows.filter((row) => row.model_match_status === 'matched').length;
const unmatchedCount = rows.length - matchedCount;
const observedAt = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
}).format(Date.parse(data.generated_at));

const categoryLabels: Record<(typeof LIVEBENCH2_VIEW_CATEGORIES)[number], string> = {
  long_agentic: 'Long agentic',
  reasoning: 'Reasoning',
  coding: 'Coding',
  browser: 'Browser',
  data_analysis: 'Data analysis',
  research: 'Research',
  design: 'Design',
};

export const metadata = pageMetadata(
  '/research/benchmark-evidence',
  'LiveBench 2.0 Evidence Snapshot',
  'Review dated LiveBench 2.0 source results by model and category, with FreeBench model matching and source attribution.'
);

export default function BenchmarkEvidencePage() {
  return (
    <article className="max-w-6xl space-y-6">
      <header className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Research snapshot · shadow data</p>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">LiveBench 2.0 category evidence</h1>
        <p className="max-w-4xl text-sm leading-relaxed text-zinc-300">
          These are results from LiveBench 2.0 release <code>{data.release}</code>, preserved by raw source model ID.
          They are not a FreeBench composite, and FreeBench did not independently run these benchmark tasks.
          Model matching only indicates whether an exact configured FreeBench alias was found.
        </p>
      </header>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Source observations', String(data.evidence.length)],
          ['Source model IDs', String(rows.length)],
          ['Matched to FreeBench ID', String(matchedCount)],
          ['Unmatched source IDs', String(unmatchedCount)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
            <dt className="text-xs text-zinc-400">{label}</dt>
            <dd className="mt-1 text-xl font-semibold text-zinc-50">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="livebench-snapshot-details" className="space-y-2 text-sm text-zinc-300">
        <h2 id="livebench-snapshot-details" className="text-lg font-semibold text-zinc-100">Snapshot details</h2>
        <p>Retrieved <time dateTime={data.generated_at}>{observedAt} UTC</time>. Values are displayed on the source&apos;s 0–100 percentage scale. A dash means the source had no value; zero is a reported score.</p>
        <p>
          Source: <a className="text-emerald-300 hover:underline" href={data.source_url}>LiveBench 2.0 release table</a>.
          {' '}{data.attribution}
        </p>
        <a className="inline-block font-medium text-emerald-300 hover:underline" href="/research/benchmark-evidence/data" download="freebench-livebench2-20261216-evidence.json">
          Download the exact JSON evidence snapshot
        </a>
      </section>

      <section aria-labelledby="livebench-model-results" className="space-y-3">
        <h2 id="livebench-model-results" className="text-lg font-semibold text-zinc-50">Results by source model ID</h2>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full min-w-[980px] text-left text-sm text-zinc-300">
            <caption className="sr-only">LiveBench 2.0 results by source model ID and category</caption>
            <thead className="bg-zinc-900 text-zinc-100">
              <tr>
                <th scope="col" className="p-3">Source model ID</th>
                <th scope="col" className="p-3">FreeBench match</th>
                {LIVEBENCH2_VIEW_CATEGORIES.map((category) => (
                  <th scope="col" key={category} className="p-3">{categoryLabels[category]}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {rows.map((row) => (
                <tr key={row.raw_model_id}>
                  <th scope="row" className="max-w-64 break-all p-3 font-medium text-zinc-100">{row.raw_model_id}</th>
                  <td className="p-3">
                    {row.model_match_status === 'matched' ? (
                      <span className="text-emerald-300" title={row.canonical_id ?? undefined}>Matched</span>
                    ) : <span className="text-amber-300">Unmatched</span>}
                    {row.canonical_id ? <span className="mt-1 block break-all text-xs text-zinc-400">{row.canonical_id}</span> : null}
                  </td>
                  {LIVEBENCH2_VIEW_CATEGORIES.map((category) => {
                    const score = row.scores[category];
                    return <td key={category} className="p-3 tabular-nums">{score === undefined ? '—' : `${score}%`}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs leading-relaxed text-zinc-400">
          Unmatched source IDs remain visible here but are not provider listings or FreeBench routeable models. This snapshot uses one benchmark family, so the category values are not combined into an overall score.
        </p>
      </section>
    </article>
  );
}
