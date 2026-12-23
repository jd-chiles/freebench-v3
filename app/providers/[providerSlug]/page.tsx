import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink, ShieldAlert } from 'lucide-react';
import { JsonLd } from '@/components/JsonLd';
import { SnippetPanel } from '@/components/SnippetPanel';
import { getProviderPageData } from '@/lib/data/queries';
import { sortProviderOfferings } from '@/lib/providers/limits';
import { getProvidersConfig } from '@/lib/providers/types';
import { pageMetadata } from '@/lib/seo';
import { getProviderObservations } from '@/lib/seo-providers';
import { getSiteUrl } from '@/lib/site';
import type { ProviderSlug } from '@/lib/supabase/types';
import { CatalogObservation } from '../ObservationTime';
import { GroqNotes, KiloNotes, OpenCodeNotes, OpenRouterNotes } from './ProviderAccessNotes';
import { ProviderModelTable } from './ProviderModelTable';

export const revalidate = 3600;

const notes: Partial<Record<ProviderSlug, () => React.JSX.Element>> = {
  groq: GroqNotes,
  kilo: KiloNotes,
  opencode: OpenCodeNotes,
  openrouter: OpenRouterNotes,
};

export function generateStaticParams() {
  const slugs = Object.keys(getProvidersConfig()) as ProviderSlug[];
  return slugs.map((providerSlug) => ({ providerSlug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ providerSlug: string }>;
}): Promise<Metadata> {
  const { providerSlug } = await params;
  const configMap = getProvidersConfig();
  if (!Object.hasOwn(configMap, providerSlug)) return {};
  const cfg = configMap[providerSlug as ProviderSlug];
  const title = cfg.tier_type === 'paid_only'
    ? `${cfg.display_name} API Access and Benchmarks`
    : `${cfg.display_name} Free Models, Rate Limits & Benchmarks`;
  const description = cfg.tier_type === 'paid_only'
    ? `${cfg.display_name} API inference requires paid usage; compare model benchmarks and free access from other providers.`
    : `Find ${cfg.display_name} free model IDs, access and rate-limit details, coding benchmarks and dated FreeBench observations.`;
  return pageMetadata(`/providers/${providerSlug}`, title, description);
}

export default async function ProviderPage({
  params,
}: {
  params: Promise<{ providerSlug: string }>;
}) {
  const { providerSlug } = await params;
  const configMap = getProvidersConfig();
  if (!Object.hasOwn(configMap, providerSlug)) notFound();

  const slug = providerSlug as ProviderSlug;
  const cfg = configMap[slug];
  const { models, isDemoData } = await getProviderPageData(slug);
  const observation = getProviderObservations(models).get(slug);
  const AccessNotes = notes[slug];
  const providerDirectory = `${getSiteUrl()}/providers`;

  return (
    <div className="min-w-0 space-y-6">
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Free API providers', item: providerDirectory },
          { '@type': 'ListItem', position: 2, name: cfg.display_name, item: `${providerDirectory}/${slug}` },
        ],
      }} />
      <Link
        href="/providers"
        className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Free API providers</span>
      </Link>

      <section className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 data-journey-entity={slug} className="text-2xl font-bold text-zinc-50">{cfg.display_name} {cfg.tier_type === 'paid_only' ? 'API Access' : 'Free Models and Rate Limits'}</h1>
            {cfg.tier_type === 'paid_only' ? (
              <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">Paid API</span>
            ) : cfg.tier_type === 'trial_credit' ? (
              <span className="rounded border border-dashed border-amber-500/50 bg-amber-500/15 px-2 py-0.5 font-mono text-xs text-amber-200">
                One-Time Credit
              </span>
            ) : (
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-xs text-emerald-300">
                {slug === 'opencode' ? 'Limited-Time Free Listings' : 'Recurring Free Tier'}
              </span>
            )}
            {cfg.access_mode === 'harness_only' ? (
              <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 font-mono text-xs text-violet-200">
                Harness-Only ({cfg.harness_name ?? cfg.display_name})
              </span>
            ) : (
              <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
                Direct API Endpoint
              </span>
            )}
            {!AccessNotes && cfg.trains_on_data ? (
              <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 font-mono text-xs text-rose-300">
                <ShieldAlert className="h-3.5 w-3.5" /> May train on free prompts
              </span>
            ) : null}
          </div>
          {!AccessNotes ? <p className="font-mono text-xs text-zinc-400">
            Reference limits <span className="text-zinc-200">{cfg.rpm_limit}</span> ·{' '}
            <span className="text-zinc-200">{cfg.rpd_limit}</span> · {cfg.tier_type === 'paid_only' ? 'Paid API usage required' : cfg.requires_credit_card ? 'Credit card required' : 'No credit card required'}
          </p> : null}
          {!AccessNotes && cfg.tier_note ? (
            <p className="text-xs text-zinc-300">{cfg.tier_note}</p>
          ) : null}
          {!AccessNotes && cfg.privacy_note ? (
            <p className="text-xs text-zinc-400">{cfg.privacy_note}</p>
          ) : null}
          <p className="text-xs text-zinc-300">
            {isDemoData ? 'Historical snapshot · ' : ''}Latest catalog sighting{' '}
            <CatalogObservation timestamp={observation?.lastObservedAt} isDemoData={isDemoData} />
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <a
            href={`/go/${slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            <span>{cfg.access_mode === 'harness_only' ? 'Open Provider' : 'Provider Access'}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          {cfg.upgrade_url ? (
            <a
              href={cfg.upgrade_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-600"
            >
              <span>Need Higher Limits?</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </div>
      </section>

      {AccessNotes ? <AccessNotes /> : null}

      <ProviderModelTable models={models} slug={slug} isDemoData={isDemoData} />

      {models[0] && slug !== 'opencode' && slug !== 'kilo' ? (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-zinc-100">
            Quick-Start Snippet ({models[0].display_name})
          </h2>
          <SnippetPanel
            providers={sortProviderOfferings(models[0].providers).filter((p) => p.provider_slug === slug)}
            canonicalId={models[0].canonical_id}
          />
        </section>
      ) : null}
      <nav aria-label="Related API resources" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link href="/best/coding" className="text-emerald-300 hover:underline">Free coding model rankings</Link>
        <Link href="/guides/opencode" className="text-emerald-300 hover:underline">OpenCode setup</Link>
        <Link href="/guides/hermes" className="text-emerald-300 hover:underline">Hermes Agent setup</Link>
        <Link href="/guides/kilo" className="text-emerald-300 hover:underline">Kilo setup</Link>
      </nav>
    </div>
  );
}
