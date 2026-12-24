import Link from 'next/link';
import { pageMetadata } from '@/lib/seo';
import { GUIDES, guideHref } from './content';

const title = 'Free AI Coding Setup Guides';
const description = 'Set up free AI models in OpenCode, Hermes Agent or Kilo Code, and check Vercel AI Gateway free credits. Compare provider access, check costs and test model and tool compatibility.';

export const metadata = pageMetadata('/guides', title, description);

export default function GuidesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="atlas-hero space-y-2 rounded-xl border border-zinc-800 p-5 sm:p-6">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">{title}</h1>
        <p className="text-sm leading-relaxed text-zinc-400">{description}</p>
      </header>

      <ul className="grid gap-4 md:grid-cols-2">
        {GUIDES.map((guide) => (
          <li key={guide.slug} className="space-y-2 rounded-lg border border-zinc-800 bg-white/40 p-4">
            <h2 className="text-base font-semibold">
              <Link href={guideHref(guide)} className="text-emerald-400 underline-offset-4 hover:underline">
                {guide.title}
              </Link>
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300">{guide.access}</p>
            <p className="text-xs text-zinc-400">
              Sources reviewed <time dateTime={guide.reviewed}>{guide.reviewed}</time>
            </p>
          </li>
        ))}
      </ul>

      <section className="space-y-2 border-t border-zinc-800 pt-5" aria-labelledby="compare-models">
        <h2 id="compare-models" className="text-base font-semibold text-zinc-100">Compare models before setup</h2>
        <p className="text-sm leading-relaxed text-zinc-400">
          Use the{' '}
          <Link href="/best/agentic-coding" className="text-emerald-400 underline">agentic coding rankings</Link>{' '}
          to shortlist models, then open a model profile to check available provider IDs,
          evidence badges and limits. The guides provide instructions based on vendor documentation.
          Use each guide’s checks to verify your own setup.
        </p>
      </section>
    </div>
  );
}
