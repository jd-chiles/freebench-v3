import Link from 'next/link';
import { ProviderDirectory } from '@/components/ProviderDirectory';
import { SponsorSlot } from '@/components/SponsorSlot';
import { JsonLd } from '@/components/JsonLd';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { pageMetadata } from '@/lib/seo';
import { getProviderObservations } from '@/lib/seo-providers';
import { getSiteUrl } from '@/lib/site';
import type { ProviderSlug } from '@/lib/supabase/types';

export const revalidate = 3600;

const title = 'Free LLM API Providers and Rate Limits';
const description = 'Compare free LLM APIs including OpenRouter and Groq by recurring access, trial credits, rate limits and the latest FreeBench catalog observations.';
const url = `${getSiteUrl()}/providers`;

export const metadata = pageMetadata('/providers', title, description);

const featuredQuotas: Partial<Record<ProviderSlug, { readonly label: string; readonly source: string }>> = {
  openrouter: { label: '20 requests/minute, 50/day standard for :free variants', source: 'https://openrouter.ai/collections/free-models/' },
  groq: { label: 'Request and token limits vary by model and organization', source: 'https://console.groq.com/docs/rate-limits' },
  kilo: { label: '200 free requests per hour per IP address', source: 'https://kilo.ai/docs/gateway/usage-and-billing' },
  opencode: { label: 'Check current terms for the exact model', source: 'https://opencode.ai/docs/console/models/#free-models' },
};

export default async function ProvidersPage() {
  const { models, isDemoData } = await getLeaderboardData();
  const observations = getProviderObservations(models);
  const providers = getProvidersConfig();
  const slugs = Object.keys(providers) as ProviderSlug[];
  const directory = slugs.map((slug) => {
    const provider = providers[slug];
    const observation = observations.get(slug);
    const quota = featuredQuotas[slug];
    const modelNames = models.flatMap((model) => model.providers.filter((offering) => offering.provider_slug === slug).map((offering) => offering.raw_display_name ?? model.display_name));
    return {
      slug,
      name: provider.display_name,
      tier: provider.tier_type === 'trial_credit' ? 'Trial credit' : slug === 'opencode' ? 'Listed free' : 'Recurring free',
      mode: provider.access_mode === 'harness_only' ? `Use with ${provider.harness_name ?? provider.display_name}` : 'Direct API',
      limits: quota?.label ?? `${provider.rpm_limit} · ${provider.rpd_limit}`,
      limitsHref: quota?.source ?? null,
      listings: observation?.listings ?? null,
      lastObservedAt: observation?.lastObservedAt ?? null,
      modelNames,
    };
  });

  return (
    <div className="portfolio-page min-w-0 space-y-6">
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url,
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: slugs.map((slug, index) => ({
            '@type': 'ListItem', position: index + 1, name: providers[slug].display_name, url: `${url}/${slug}`,
          })),
        },
      }} />

      <header className="space-y-3">
        <Link href="/" className="text-xs text-zinc-400 hover:text-zinc-100">← Model leaderboard</Link>
        <h1 className="text-4xl font-bold tracking-tight text-zinc-50 sm:text-5xl">Compare free AI API providers</h1>
        <p className="max-w-3xl text-sm leading-6 text-zinc-300">
          Choose a recurring free tier for ongoing development. Trial credits are useful for short evaluations, and
          harness-only access requires the provider&apos;s named app. Compare the limits with your expected request
          and token usage before choosing an API.
        </p>
      </header>

      <ProviderDirectory entries={directory} historical={isDemoData} />
      <SponsorSlot />

      <section aria-labelledby="choose-free-endpoint" className="max-w-3xl space-y-3 text-sm leading-6 text-zinc-300">
        <h2 id="choose-free-endpoint" className="text-lg font-semibold text-zinc-100">
          OpenRouter or Groq for a free LLM API endpoint?
        </h2>
        <p>
          Use <Link href="/providers/openrouter" className="text-emerald-300 hover:underline">OpenRouter</Link> to
          try different model families with one API key. The free router can pick a different model on
          each request. For a test you want to repeat, use the exact <code>:free</code> model ID and
          check your daily allowance first.{' '}
          <a href="https://openrouter.ai/docs/guides/routing/routers/free-router" className="underline underline-offset-2">OpenRouter routing docs</a>
        </p>
        <p>
          Use <Link href="/providers/groq" className="text-emerald-300 hover:underline">Groq</Link> if
          its catalog has the specific hosted model you want. Check both requests and tokens for that
          model. Rate limits apply to the organization, so keys in the same organization share its
          quota.{' '}
          <a href="https://console.groq.com/docs/rate-limits" className="underline underline-offset-2">Groq rate-limit docs</a>
        </p>
        <p>
          Check the <Link href="/research/free-llm-availability" className="text-emerald-300 hover:underline">observed endpoint samples</Link>{' '}
          for recent request outcomes. The probe samples report what FreeBench observed. Your account
          terms determine how many requests you can make.
        </p>
      </section>

      <nav aria-label="Free API resources" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link href="/best/coding" className="text-emerald-300 hover:underline">Compare coding models</Link>
        <Link href="/guides" className="text-emerald-300 hover:underline">Coding agent setup guides</Link>
        <Link href="/proxy" className="text-emerald-300 hover:underline">Set up API fallback</Link>
      </nav>
    </div>
  );
}
