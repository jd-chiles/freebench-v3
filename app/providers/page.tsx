import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { pageMetadata } from '@/lib/seo';
import { getProviderObservations } from '@/lib/seo-providers';
import { getSiteUrl } from '@/lib/site';
import type { ProviderSlug } from '@/lib/supabase/types';
import { CatalogObservation } from './ObservationTime';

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

  return (
    <div className="min-w-0 space-y-6">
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
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">{title}</h1>
        <p className="max-w-3xl text-sm leading-6 text-zinc-300">
          Choose a recurring free tier for ongoing development. Trial credits are useful for short evaluations, and
          harness-only access requires the provider&apos;s named app. Compare the limits with your expected request
          and token usage before choosing an API.
        </p>
      </header>

      <section className="space-y-3" aria-labelledby="provider-comparison">
        <h2 id="provider-comparison" className="text-lg font-semibold text-zinc-100">Provider comparison</h2>
        <p className="text-sm leading-6 text-zinc-400">
          {isDemoData ? 'Showing a historical catalog snapshot. ' : ''}
          FreeBench records the last successful catalog sighting among the listed models. Rate-limit references
          come from linked vendor documentation or the FreeBench catalog. Check your account for exact limits.
        </p>
        <p className="text-xs text-zinc-400 md:hidden">Scroll the table for rate limits and catalog dates.</p>
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40" role="region" aria-labelledby="provider-comparison" tabIndex={0}>
          <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <caption className="sr-only">Free LLM API providers, access, rate limits and catalog observations</caption>
            <thead className="border-b border-zinc-800 bg-zinc-950/70 text-xs text-zinc-400">
              <tr>
                <th scope="col" className="px-4 py-3">Provider</th>
                <th scope="col" className="px-4 py-3">Access</th>
                <th scope="col" className="px-4 py-3">Rate-limit reference</th>
                <th scope="col" className="px-4 py-3">Listings</th>
                <th scope="col" className="px-4 py-3">Latest catalog sighting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-300">
              {slugs.map((slug) => {
                const provider = providers[slug];
                const observation = observations.get(slug);
                const quota = featuredQuotas[slug];
                return (
                  <tr key={slug}>
                    <th scope="row" className="px-4 py-3 font-medium">
                      <Link href={`/providers/${slug}`} className="text-emerald-300 hover:underline">{provider.display_name}</Link>
                    </th>
                    <td className="px-4 py-3">
                      {slug === 'opencode' ? 'Limited-time free listings' : provider.tier_type === 'paid_only' ? 'Paid API only' : provider.tier_type === 'trial_credit' ? 'Trial access' : 'Recurring free tier'}
                      <span className="block text-xs text-zinc-400">
                        {provider.access_mode === 'harness_only' ? `In ${provider.harness_name ?? provider.display_name}` : 'Direct API'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {quota ? <a href={quota.source} className="underline decoration-zinc-500 underline-offset-2 hover:text-zinc-100">{quota.label}</a> : `${provider.rpm_limit} · ${provider.rpd_limit}`}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">{observation?.listings ?? '—'}</td>
                    <td className="px-4 py-3 text-xs"><CatalogObservation timestamp={observation?.lastObservedAt} isDemoData={isDemoData} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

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
