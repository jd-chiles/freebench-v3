import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';
import snapshot from '@/docs/sdd/features/benchmark-source-expansion-sprint-4/bfcl-run.json';
import { buildBfclEvidenceViewRows } from '@/lib/research/bfcl-evidence-view';
import { pageMetadata } from '@/lib/seo';

interface BfclExport {
  generated_at: string;
  release: string;
  attribution: string;
  source_url: string;
  evidence: BenchmarkEvidence[];
}

const data = snapshot as BfclExport;
const rows = buildBfclEvidenceViewRows(data.evidence);
const categories = [...new Set(data.evidence.map((item) => item.category))];
const matched = rows.filter((row) => row.model_match_status === 'matched').length;
const ambiguous = rows.filter((row) => row.model_match_status === 'ambiguous').length;
const columns = new Map(data.evidence.map((item) => [item.category, item.protocol_metadata.source_category_column]));

export const metadata = pageMetadata(
  '/research/benchmark-evidence/bfcl',
  'BFCL V4 Tool Use Evidence Snapshot',
  'Review Berkeley Function Calling Leaderboard V4 category evidence by source model, with model matching, provenance, and freshness notes.'
);

export default function BfclEvidencePage() {
  return (
    <article className="max-w-6xl space-y-6">
      <header className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Research snapshot · shadow data</p>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">BFCL V4 tool-use category evidence</h1>
        <p className="max-w-4xl text-sm leading-relaxed text-zinc-300">
          This snapshot preserves Berkeley Function Calling Leaderboard V4 category results by their original model labels.
          It is separate from the FreeBench composite and was not independently evaluated by FreeBench. The official source
          reports its last update as April 12, 2026, so this evidence is older than the current project date.
        </p>
      </header>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Source observations', String(data.evidence.length)],
          ['Source model labels', String(rows.length)],
          ['Matched IDs', String(matched)],
          ['Ambiguous IDs', String(ambiguous)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
            <dt className="text-xs text-zinc-400">{label}</dt>
            <dd className="mt-1 text-xl font-semibold text-zinc-50">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="space-y-2 text-sm text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-100">Snapshot details</h2>
        <p>Official source update: <time dateTime="2026-04-12">April 12, 2026</time>. Retrieved: <time dateTime={data.generated_at}>{data.generated_at}</time>. Values remain on the source 0–100 percentage scale.</p>
        <p>BFCL includes function/tool calling and multi-turn agentic evaluation. Format sensitivity metrics are deltas where lower values can indicate less sensitivity; they are shown as reported and not combined with accuracy values.</p>
        <p>Source: <a className="text-emerald-300 hover:underline" href={data.source_url}>BFCL results CSV</a>. {data.attribution}</p>
        <a className="inline-block font-medium text-emerald-300 hover:underline" href="/research/benchmark-evidence/bfcl/data" download="freebench-bfcl-v4-20260412-evidence.json">Download exact JSON evidence snapshot</a>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-zinc-50">Results by source model label</h2>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full min-w-[1800px] text-left text-sm text-zinc-300">
            <caption className="sr-only">BFCL V4 reported category scores by source model label</caption>
            <thead className="bg-zinc-900 text-zinc-100"><tr>
              <th scope="col" className="sticky left-0 z-10 bg-zinc-900 p-3">Source model label</th>
              <th scope="col" className="p-3">FreeBench match</th>
              {categories.map((category) => <th scope="col" key={category} className="max-w-40 p-3" title={String(columns.get(category) ?? category)}>{String(columns.get(category) ?? category)}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-zinc-800">{rows.map((row) => <tr key={row.raw_model_id}>
              <th scope="row" className="sticky left-0 max-w-72 break-all bg-zinc-950 p-3 font-medium text-zinc-100">{row.raw_model_id}</th>
              <td className="p-3">{row.model_match_status === 'matched' ? <span className="text-emerald-300" title={row.canonical_id ?? undefined}>Matched</span> : <span className="text-amber-300">{row.model_match_status}</span>}{row.canonical_id ? <span className="mt-1 block break-all text-xs text-zinc-400">{row.canonical_id}</span> : null}</td>
              {categories.map((category) => <td key={category} className="p-3 tabular-nums">{row.scores[category] === undefined ? '—' : `${row.scores[category]}%`}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <p className="text-xs leading-relaxed text-zinc-400">FreeBench keeps the source&apos;s aggregate, rank, cost and latency out of its shadow score inputs. Source models that collapse to the same configured alias remain ambiguous, including FC and prompt variants. No cross-category overall score is computed.</p>
      </section>
    </article>
  );
}
