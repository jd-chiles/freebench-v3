import Link from 'next/link';
import { pageMetadata } from '@/lib/seo';
import { getMonthlyEditions, monthFormat, monthlyEditionPath } from '@/lib/research/monthly-editions';

export const metadata = pageMetadata(
  '/research',
  'Free AI Inference Research & Data',
  'Read FreeBench research on free LLM API availability and catalog changes. Download endpoint probe samples and review how the benchmarks are qualified.',
);

const research = [
  {
    href: '/research/benchmark-evidence',
    title: 'LiveBench 2.0 evidence snapshot',
    description: 'Inspect dated source category results, model-match coverage, and downloadable evidence. These results are shown separately from FreeBench scores and routing.',
  },
  {
    href: '/research/benchmark-evidence/bfcl',
    title: 'BFCL V4 tool-use evidence snapshot',
    description: 'Review dated function-calling and agentic category results, model-match coverage, source attribution, and freshness limits.',
  },
  {
    href: '/research/free-llm-availability',
    title: 'Free LLM API availability',
    description: 'Compare successful requests, HTTP 429s, and latency measurements from rotating endpoint probes. Download the underlying observations.',
  },
  {
    href: '/research/monthly-inference-report',
    title: 'State of Free AI Inference',
    description: 'Review provider catalog additions, removals, quota changes, and observation coverage in the latest completed UTC month.',
  },
  {
    href: '/benchmarks',
    title: 'Free AI model and agent benchmarks',
    description: 'See how FreeBench compares coding and tool-calling evidence and what qualifies a set of endpoint evaluations for publication.',
  },
] as const;

export default function ResearchPage() {
  return (
    <article className="max-w-4xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
          Free AI Inference Research
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          FreeBench tracks what providers list, which endpoints respond to test requests, and how
          tested endpoints score on repeatable tasks. Each research page documents its source, time
          window, and coverage so you can interpret the results for your own workload.
        </p>
      </header>
      <ul className="grid gap-3 md:grid-cols-3">
        {research.map((entry) => (
          <li key={entry.href} className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
            <h2 className="font-semibold text-zinc-50">
              <Link className="text-emerald-300 hover:underline" href={entry.href}>{entry.title}</Link>
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300">{entry.description}</p>
          </li>
        ))}
      </ul>
      <section aria-labelledby="published-monthly-editions" className="space-y-2">
        <h2 id="published-monthly-editions" className="font-semibold text-zinc-100">Monthly report archive</h2>
        <ul className="space-y-1 text-sm">
          {getMonthlyEditions().map(({ edition, start }) => (
            <li key={edition}><Link className="text-emerald-300 hover:underline" href={monthlyEditionPath(edition)}>
              State of Free AI Inference for {monthFormat.format(Date.parse(start))}
            </Link></li>
          ))}
        </ul>
      </section>
      <p className="text-sm text-zinc-300">
        The <Link className="text-emerald-300 hover:underline" href="/providers">provider comparison</Link>{' '}
        lists access requirements for trying an endpoint yourself.
      </p>
    </article>
  );
}
