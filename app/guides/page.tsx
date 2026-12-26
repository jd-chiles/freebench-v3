import Link from 'next/link';
import { GuideExplorer } from '@/components/GuideExplorer';
import { pageMetadata } from '@/lib/seo';
import { GUIDES } from './content';

const title = 'Free AI Coding Setup Guides';
const description = 'Set up free AI models in OpenCode, Hermes Agent or Kilo Code, and check Vercel AI Gateway free credits. Compare provider access, check costs and test model and tool compatibility.';

export const metadata = pageMetadata('/guides', title, description);

export default function GuidesPage() {
  return (
    <div className="portfolio-page mx-auto max-w-6xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-zinc-50 sm:text-5xl">Practical guides for using free AI</h1>
        <p className="text-sm leading-relaxed text-zinc-400">{description}</p>
      </header>

      <GuideExplorer guides={GUIDES} />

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
