import Link from 'next/link';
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
  const catalog = [...models].sort((a, b) => a.display_name.localeCompare(b.display_name));

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-zinc-50 sm:text-3xl">Free AI Model Catalog</h1>
        <p className="max-w-2xl text-sm text-zinc-400">
          Browse listed models and open a profile for provider-specific model IDs, access
          terms and benchmark evidence. This catalog includes endpoints that the routing API
          filters out by default because of reliability concerns. For task rankings, see the{' '}
          <Link className="text-emerald-300 underline" href="/">FreeBench leaderboard</Link>.
        </p>
        {isDemoData && <p className="text-sm text-amber-300">Showing the bundled seed snapshot. Check the provider for current access.</p>}
      </header>
      {catalog.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.map((model) => (
            <li key={model.canonical_id}>
              <Link className="block break-words rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 text-sm text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300" href={`/models/${encodeURIComponent(model.canonical_id)}`}>
                {model.display_name}
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-zinc-400">No models are in the current catalog.</p>}
      <p className="flex flex-wrap gap-4 text-sm text-emerald-300">
        <Link className="hover:underline" href="/providers">Compare providers</Link>
        <Link className="hover:underline" href="/compare">Compare models side by side</Link>
      </p>
    </div>
  );
}
