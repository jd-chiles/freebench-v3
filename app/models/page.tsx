import { getLeaderboardData } from '@/lib/data/queries';
import { pageMetadata } from '@/lib/seo';
import { getProvidersConfig } from '@/lib/providers/types';
import { ModelCatalog } from '@/components/research/ModelCatalog';
import { PageIntro } from '@/components/research/PageIntro';

export const revalidate = 3600;
export const metadata = pageMetadata(
  '/models',
  'Free AI Model Catalog',
  'Explore free AI models by task, provider, context length, verified benchmark evidence, and listed inference limits.',
);

export default async function ModelsPage() {
  const { models, isDemoData } = await getLeaderboardData();
  const providerOptions = Object.entries(getProvidersConfig()).map(([slug, provider]) => ({
    slug,
    name: provider.display_name.replace(' (Free)', ''),
  }));

  return (
    <div className="space-y-3">
      <PageIntro title="Explore free AI models" description="A public atlas of AI models you can use for free — with clear limits, capabilities, and benchmark results." />
      <ModelCatalog models={models} providerOptions={providerOptions} isDemoData={isDemoData} />
    </div>
  );
}
