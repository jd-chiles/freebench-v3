import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Send } from 'lucide-react';
import { SocialDraftsClient } from '@/components/social/SocialDraftsClient';
import { getChangelogEvents, getEvalRuns, getLeaderboardData } from '@/lib/data/queries';
import { getSiteUrl } from '@/lib/site';
import { generateSocialDrafts } from '@/lib/social/generator';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Social Draft Studio — FreeBench',
  description:
    'Auto-generated X post drafts from live FreeBench rankings, FB-Eval v2 stealth benchmarks, availability alerts, and KOL radar.',
  robots: { index: false, follow: false },
};

export default async function SocialStudioPage() {
  const [{ models, recentPulse, isDemoData }, { events }, evalRuns] = await Promise.all([
    getLeaderboardData(),
    getChangelogEvents(),
    getEvalRuns(40),
  ]);

  const drafts = generateSocialDrafts({
    models,
    events,
    evalRuns,
    pulseItems: recentPulse,
    siteUrl: getSiteUrl(),
    maxDrafts: 12,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Leaderboard</span>
        </Link>
        <Link href="/status" className="font-mono text-xs text-zinc-400 hover:text-zinc-200">
          Sync Status →
        </Link>
      </div>

      <section className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
          <Send className="h-3.5 w-3.5" />
          <span>1-Click X Post Studio · $0/mo</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Auto-Generated X Post Drafts
        </h1>
        <p className="max-w-3xl text-sm text-zinc-300">
          Automatically curated from new <code className="text-zinc-100">#1</code> leaders,
          FB-Eval v2 stealth vs. frontier benchmarks, major free-tier drops/additions, and KOL
          releases. Edit inline and click <strong className="text-emerald-300">Post to X</strong>{' '}
          to publish in one click with zero X API fees.
        </p>
      </section>

      <SocialDraftsClient drafts={drafts} isDemoData={isDemoData} />

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-4 text-xs text-zinc-400">
        Automation CLI: run <code className="font-mono text-zinc-200">npm run social</code> locally
        or enable <code className="font-mono text-zinc-200">DISCORD_WEBHOOK_URL</code> /{' '}
        <code className="font-mono text-zinc-200">SLACK_WEBHOOK_URL</code> /{' '}
        <code className="font-mono text-zinc-200">BLUESKY_AUTOPOST=true</code> in{' '}
        <code className="font-mono text-zinc-200">.github/workflows/social.yml</code>.
      </div>
    </div>
  );
}
