import { pageMetadata } from '@/lib/seo';
import { GuideExplorer } from './GuideExplorer';
import { PageIntro } from '@/components/research/PageIntro';

const title = 'Practical guides for using free AI';
const description = 'Step-by-step tutorials to get started with free AI tiers, from quick setup to real workflows in coding and chat tools.';

export const metadata = pageMetadata('/guides', title, description);

export default function GuidesPage() {
  return (
    <div className="space-y-3">
      <PageIntro title={title} description={description} />
      <GuideExplorer />
    </div>
  );
}
