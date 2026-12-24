import Link from 'next/link';
import { Suspense } from 'react';
import { LeaderboardClient } from '@/components/leaderboard/LeaderboardClient';
import { getLeaderboardData } from '@/lib/data/queries';
import { pageMetadata } from '@/lib/seo';

export const revalidate = 3600;
export const metadata = pageMetadata(
  '/models',
  'Free AI Model Catalog',
  'Browse AI models with listed free-tier access. Open a model profile for exact API IDs, provider limits, benchmark coverage and observed endpoint status.',
);

export default async function ModelsPage() {
  const { models, isDemoData } = await getLeaderboardData();
  return (
    <div className="space-y-5">
      <header className="atlas-hero space-y-2 rounded-xl border border-zinc-800 p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-400">Models</p>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">Explore free AI models</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          Browse free-tier AI models, compare provider limits and benchmark evidence, then open a model profile for exact API IDs and access terms. For methodology and task rankings, see the{' '}
          <Link className="font-medium text-emerald-400 underline underline-offset-2" href="/">FreeBench leaderboard</Link>.
        </p>
        {isDemoData && <p className="text-sm text-amber-300">Showing the bundled seed snapshot. Check the provider for current access.</p>}
      </header>
      {models.length > 0 ? (
        <Suspense fallback={<p className="rounded-xl border border-zinc-200 bg-white p-5 text-sm text-zinc-600">Loading the model catalog…</p>}>
          <LeaderboardClient models={models} initialCategory="overall" />
        </Suspense>
      ) : <p className="text-sm text-zinc-400">No models are in the current catalog.</p>}
      <p className="flex flex-wrap gap-4 text-sm text-emerald-300">
        <Link className="hover:underline" href="/providers">Compare providers</Link>
        <Link className="hover:underline" href="/compare">Compare models side by side</Link>
      </p>
    </div>
  );
}
