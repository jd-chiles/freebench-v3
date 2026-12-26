import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { BENCHMARK_DATA_PATH, getQualifiedBenchmarkCohort } from '@/lib/research/benchmark-cohort';
import { formatScore } from '@/lib/format';
import { pageMetadata } from '@/lib/seo';
import { getSiteUrl } from '@/lib/site';
import { FB_EVAL_SUITE_VERSION } from '@/lib/evals/types';

export const revalidate = 3600;

const description = 'Compare evidence from coding and tool-calling benchmarks, and review or download qualified FreeBench endpoint evaluations.';
export const metadata = pageMetadata('/benchmarks', 'Free AI Model and Agent Benchmarks', description);

const benchmarks = [
  {
    title: 'Coding',
    href: '/best/coding',
    note: 'Use the coding ranking for a starting point. LiveBench tests programming tasks, and SWE-bench Verified measures work on real repository issues.',
    sources: [{ name: 'LiveBench', url: 'https://livebench.ai/' }, { name: 'SWE-bench', url: 'https://www.swebench.com/' }],
  },
  {
    title: 'Tool calling',
    href: '/best/tool-calling',
    note: 'Use BFCL for function-calling evidence. Actual support also depends on how the serving endpoint accepts and returns calls.',
    sources: [{ name: 'Berkeley Function Calling Leaderboard', url: 'https://gorilla.cs.berkeley.edu/leaderboard.html' }],
  },
  {
    title: 'Agentic coding',
    href: '/best/agentic-coding',
    note: 'The task ranking combines coding, tool calling, reasoning, and context evidence. Harness configuration, endpoint quotas, and tool availability affect multi-step work.',
    sources: [{ name: 'FreeBench scoring code', url: 'https://github.com/jd-chiles/freebench-v3/blob/main/lib/scoring/composite.ts' }],
  },
] as const;

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

export default async function BenchmarksPage() {
  const { models } = await getLeaderboardData();
  const codingLeaders = [...models].filter((model) => typeof model.livebench_coding === 'number').sort((a, b) => (b.livebench_coding ?? 0) - (a.livebench_coding ?? 0)).slice(0, 4);
  const cohort = await getQualifiedBenchmarkCohort();
  const providers = new Map(Object.entries(getProvidersConfig()));
  const origin = getSiteUrl();

  return (
    <article className="portfolio-page max-w-6xl space-y-6">
      {cohort ? (
        <JsonLd data={{
          '@context': 'https://schema.org',
          '@type': 'Dataset',
          name: `FreeBench FB-Eval ${cohort.suiteVersion} endpoint results (${cohort.seed} seed)`,
          description: 'Results and per-prompt scores from comparable FreeBench endpoint runs for one suite version and seed.',
          url: `${origin}/benchmarks`,
          version: `${cohort.suiteVersion}:${cohort.seed}`,
          creator: { '@type': 'Organization', name: 'FreeBench', url: `${origin}/` },
          distribution: {
            '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${origin}${BENCHMARK_DATA_PATH}`,
          },
        }} />
      ) : null}
      <header className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-zinc-50 sm:text-5xl">AI benchmarks: methodology & results</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          Start with the benchmark that matches your task. The workload rankings combine evidence
          from independent benchmarks and the free-tier catalog. Below, FreeBench reports its own
          endpoint evaluations with their suite version, monthly seed, and coverage.
        </p>
      </header>

      <ul className="grid gap-3 md:grid-cols-3">
        {benchmarks.map((benchmark) => (
          <li key={benchmark.title} className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
            <h2 className="font-semibold text-zinc-50">
              <Link className="text-emerald-300 hover:underline" href={benchmark.href}>{benchmark.title} ranking</Link>
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300">{benchmark.note}</p>
            <ul className="space-y-1 text-sm">
              {benchmark.sources.map((source) => <li key={source.url}><a className="text-emerald-300 hover:underline" href={source.url}>{source.name}</a></li>)}
            </ul>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4" aria-labelledby="method-title">
          <h2 id="method-title" className="font-semibold text-zinc-50">What we measure</h2>
          <p className="text-sm leading-relaxed text-zinc-300">Independent benchmark evidence is grouped by workload. FreeBench scores combine available pillars and display coverage so incomplete evidence stays visible.</p>
          <h3 className="font-semibold text-zinc-50">Methodology</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-300"><li>Public benchmark datasets</li><li>Consistent evaluation prompts</li><li>Reproducible configs and scoring</li><li>Periodic evidence updates</li></ul>
        </section>
        <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4" aria-labelledby="coding-chart">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="coding-chart" className="font-semibold text-zinc-50">Coding benchmark results</h2><span className="text-xs text-zinc-400">LiveBench coding · higher is better</span></div>
          <div className="space-y-3">{codingLeaders.map((model) => <div key={model.canonical_id} className="grid grid-cols-[minmax(7rem,11rem)_1fr_2.5rem] items-center gap-3 text-sm"><Link className="truncate" href={`/models/${encodeURIComponent(model.canonical_id)}`}>{model.display_name}</Link><span className="h-3 rounded bg-zinc-800"><span className="block h-full rounded bg-teal-600" style={{ width: `${Math.max(0, Math.min(100, model.livebench_coding ?? 0))}%` }} /></span><span className="font-mono tabular-nums">{(model.livebench_coding ?? 0).toFixed(1)}</span></div>)}</div>
          <nav className="flex flex-wrap gap-2 pt-2" aria-label="Benchmark categories">{benchmarks.map((benchmark) => <Link className="rounded-full border border-zinc-700 px-3 py-1 text-sm" key={benchmark.title} href={benchmark.href}>{benchmark.title}</Link>)}</nav>
        </section>
      </div>

      <section aria-labelledby="benchmark-results" className="space-y-3">
        <h2 id="benchmark-results" className="text-lg font-semibold text-zinc-50">Comparable FB-Eval endpoint results</h2>
        {cohort ? (
          <>
            <p className="text-sm text-zinc-300">
              Suite {cohort.suiteVersion}, seed {cohort.seed}. {cohort.runs.length} tested provider and model pairs.
              Scores are on a 0–100 scale. The download includes all the prompt identifiers, grades, and timings used here.
            </p>
            <ul className="flex flex-wrap gap-4 text-sm text-emerald-300">
              <li><a className="hover:underline" href={cohort.evidence.qualificationRecord}>Runtime qualification</a></li>
              <li><a className="hover:underline" href={cohort.evidence.calibrationRecord}>Calibration evidence</a></li>
              <li><a className="hover:underline" href={cohort.evidence.reviewRecord}>Release review</a></li>
              <li><a className="hover:underline" href={`https://github.com/jd-chiles/freebench-v3/tree/${cohort.evidence.sourceRevision}`}>Exact source revision</a></li>
            </ul>
            <div className="overflow-x-auto rounded-xl border border-zinc-800">
              <table className="w-full text-left text-sm text-zinc-300">
                <caption className="sr-only">FreeBench benchmark scores by model endpoint</caption>
                <thead className="bg-zinc-900 text-zinc-100">
                  <tr>
                    <th scope="col" className="p-3">Provider and model ID</th>
                    <th scope="col" className="p-3">Overall</th>
                    <th scope="col" className="p-3">Coding</th>
                    <th scope="col" className="p-3">Tool calling</th>
                    <th scope="col" className="p-3">Passed / tested</th>
                    <th scope="col" className="p-3">Measured (UTC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  {cohort.runs.map((run) => (
                    <tr key={JSON.stringify([run.provider, run.providerModelId])}>
                      <th scope="row" className="p-3 font-medium">
                        <span className="block text-xs text-zinc-400">{providers.get(run.provider)?.display_name ?? run.provider}</span>
                        <span className="break-all">{run.providerModelId}</span>
                      </th>
                      <td className="p-3">{formatScore(run.scores.overall)}</td>
                      <td className="p-3">{formatScore(run.scores.coding)}</td>
                      <td className="p-3">{formatScore(run.scores.toolCalling)}</td>
                      <td className="p-3">{run.passedCount} / {run.totalCount}</td>
                      <td className="p-3"><time dateTime={run.evaluatedAt}>{dateFormat.format(Date.parse(run.evaluatedAt))}</time></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <a href={BENCHMARK_DATA_PATH} download className="inline-block text-sm font-medium text-emerald-300 hover:underline">
              Download qualified benchmark results (JSON)
            </a>
          </>
        ) : (
          <p className="text-sm text-zinc-300">A reviewed FB-Eval cohort is currently unavailable.</p>
        )}
        <p className="text-sm leading-relaxed text-zinc-300">
          A cohort requires at least two different models on FB-Eval {FB_EVAL_SUITE_VERSION}
          using the same monthly seed. A run must
          include one result for every suite prompt, with no interrupted requests or transport failures.
          Publication requires a reviewed set of run IDs with links to runtime qualification,
          calibration, and release review. Scores reflect the tested endpoint at that time.
          A provider may change the weights behind a model ID.
        </p>
      </section>

      <section aria-labelledby="benchmark-reproduce" className="space-y-2 text-sm leading-relaxed text-zinc-300">
        <h2 id="benchmark-reproduce" className="text-lg font-semibold text-zinc-50">Reproduce the grading checks</h2>
        <p>Check out the suite version used by the cohort and replace <code>YYYY-MM</code> with its reported seed.</p>
        <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"><code>npm run eval -- --dry-run --seed=YYYY-MM</code></pre>
        <p>
          This exercises the local checks with reference answers. Repeating an endpoint measurement
          also requires the provider&apos;s API access and the same endpoint ID. Tool-call grades use the
          suite&apos;s scripted conversation and JSON response contract. Check support separately in
          the integration where you plan to use the model.
        </p>
        <p className="flex flex-wrap gap-x-5 gap-y-2 text-emerald-300">
          <a className="hover:underline" href="https://github.com/jd-chiles/freebench-v3/blob/main/lib/evals/suite.ts">FB-Eval suite and graders</a>
          <Link className="hover:underline" href="/eval">Explore individual runs</Link>
          <Link className="hover:underline" href="/research">More FreeBench research</Link>
        </p>
      </section>
    </article>
  );
}
