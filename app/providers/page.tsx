import Link from 'next/link';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { getProviderObservations } from '@/lib/seo-providers';
import { pageMetadata } from '@/lib/seo';
import { getSiteUrl } from '@/lib/site';
import { JsonLd } from '@/components/JsonLd';
import type { ProviderSlug } from '@/lib/supabase/types';
import { ProviderCatalog } from '@/components/research/ProviderCatalog';
import { PageIntro } from '@/components/research/PageIntro';

export const revalidate = 3600;

const title = 'Compare free AI API providers';
const description = 'Find the best free AI API provider for your needs, with clear access requirements, supported models, and current catalog evidence.';
const url = `${getSiteUrl()}/providers`;
export const metadata = pageMetadata('/providers', title, description);

export default async function ProvidersPage() {
  const { models, isDemoData } = await getLeaderboardData();
  const config = getProvidersConfig();
  const observations = getProviderObservations(models);
  const slugs = Object.keys(config) as ProviderSlug[];

  const providers = slugs.map((slug) => {
    const provider = config[slug];
    const providerModels = models
      .filter((model) => model.providers.some((offering) => offering.provider_slug === slug))
      .sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
    const offerings = providerModels.flatMap((model) => model.providers.filter((offering) => offering.provider_slug === slug));
    const probes = offerings.filter((offering) => offering.last_probe_at !== null && offering.last_probe_at !== undefined);
    const passing = probes.filter((offering) => offering.last_probe_ok === true).length;
    const status = probes.length === 0 ? 'Unprobed' : passing === 0 ? 'Unavailable' : passing === probes.length ? 'Operational' : 'Partial';
    const timestamps = offerings.map((offering) => offering.last_probe_at ?? offering.last_checked_at).filter(Boolean).sort();
    const categories = [
      ['Coding', providerModels.some((model) => model.agentic_coding_score !== null || model.livebench_coding !== null || model.aider_polyglot != null)],
      ['Tool calling', providerModels.some((model) => model.supports_tools === true)],
      ['Vision', providerModels.some((model) => model.supports_vision === true)],
      ['Long context', providerModels.some((model) => (model.context_window ?? 0) >= 128_000)],
    ].filter(([, available]) => available).map(([label]) => label);

    return {
      slug,
      name: provider.display_name.replace(' (Free)', ''),
      color: provider.badge_color ?? '#087b75',
      access: provider.tier_type === 'always_free' ? 'Recurring free' : provider.tier_type === 'trial_credit' ? 'Trial credit' : 'Paid API',
      note: provider.tier_note ?? '',
      limits: `${provider.rpm_limit} · ${provider.rpd_limit}`,
      modelNames: providerModels.slice(0, 3).map((model) => model.display_name),
      modelCount: observations.get(slug)?.listings ?? 0,
      bestFor: categories.slice(0, 2).join(' · ') || 'General inference',
      status,
      lastUpdate: timestamps.at(-1) ?? observations.get(slug)?.lastObservedAt ?? null,
      affiliateUrl: provider.affiliate_url ?? null,
    };
  }).sort((a, b) => b.modelCount - a.modelCount || a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url,
        mainEntity: { '@type': 'ItemList', itemListElement: providers.map((provider, index) => ({ '@type': 'ListItem', position: index + 1, name: provider.name, url: `${url}/${provider.slug}` })) },
      }} />
      <PageIntro title={title} description="Find the best provider for your needs — with clear free tier limits, supported models, and up-to-date availability." />
      <ProviderCatalog providers={providers} isDemoData={isDemoData} />
      <section aria-labelledby="choose-free-endpoint" className="rounded-lg border border-zinc-700 bg-white/90 px-3 py-2">
        <h2 id="choose-free-endpoint" className="text-[11px] font-bold text-zinc-50">Check provider terms and availability</h2>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-zinc-400">
          <Link className="underline decoration-zinc-400 underline-offset-2 hover:text-emerald-700" href="/providers/openrouter">OpenRouter</Link>
          <a className="underline decoration-zinc-400 underline-offset-2 hover:text-emerald-700" href="https://openrouter.ai/docs/guides/routing/routers/free-router" rel="noopener noreferrer">OpenRouter free router terms</a>
          <Link className="underline decoration-zinc-400 underline-offset-2 hover:text-emerald-700" href="/providers/groq">Groq</Link>
          <a className="underline decoration-zinc-400 underline-offset-2 hover:text-emerald-700" href="https://console.groq.com/docs/rate-limits" rel="noopener noreferrer">Groq rate limits</a>
          <a className="underline decoration-zinc-400 underline-offset-2 hover:text-emerald-700" href="/research/free-llm-availability">Availability research</a>
        </p>
      </section>
    </div>
  );
}
