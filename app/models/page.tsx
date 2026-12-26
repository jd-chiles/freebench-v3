import Link from 'next/link';
import { ModelCatalog } from '@/components/ModelCatalog';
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
  const catalog = [...models];

  return (
    <div className="portfolio-page space-y-6">
      <header className="space-y-2">
        <h1 className="text-4xl font-bold text-zinc-50 sm:text-5xl">Explore free AI models</h1>
        <p className="max-w-2xl text-sm text-zinc-400">
          A public atlas of AI models you can use for free — with clear limits, capabilities, and benchmark results.
        </p>
        {isDemoData && <p className="text-sm text-amber-300">Historical seed snapshot. Check each provider for current access.</p>}
      </header>
      {catalog.length > 0 ? <ModelCatalog models={catalog} /> : <p className="text-sm text-zinc-400">No models are in the current catalog.</p>}
      <p className="flex flex-wrap gap-4 text-sm text-emerald-300">
        <Link className="hover:underline" href="/providers">Compare providers</Link>
        <Link className="hover:underline" href="/compare">Compare models side by side</Link>
      </p>
    </div>
  );
}
