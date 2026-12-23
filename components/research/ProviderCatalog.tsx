'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

interface ProviderEntry {
  slug: string;
  name: string;
  color: string;
  access: string;
  note: string;
  limits: string;
  modelNames: string[];
  modelCount: number;
  bestFor: string;
  status: string;
  lastUpdate: string | null;
  affiliateUrl: string | null;
}

interface ProviderCatalogProps {
  providers: ProviderEntry[];
  isDemoData: boolean;
}

function dateLabel(value: string | null) {
  if (!value) return 'No recent check';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No recent check' : `Updated ${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date)}`;
}

export function ProviderCatalog({ providers, isDemoData }: ProviderCatalogProps) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const filtered = useMemo(() => {
    const value = query.trim().toLocaleLowerCase();
    if (!value) return providers;
    return providers.filter((provider) => `${provider.name} ${provider.access} ${provider.limits} ${provider.modelNames.join(' ')} ${provider.bestFor}`.toLocaleLowerCase().includes(value));
  }, [providers, query]);
  const referralProviders = providers.filter((provider) => provider.affiliateUrl);
  const visible = query.trim() || showAll ? filtered : filtered.slice(0, 4);

  return (
    <section className="space-y-2.5" aria-label="Provider comparison">
      <label className="flex h-10 items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950/90 px-3 text-zinc-500 shadow-sm min-[480px]:h-7">
        <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="sr-only">Search providers</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={'Search providers (e.g. “Google”, “high rate limit”)'} className="h-full min-w-0 flex-1 bg-transparent text-[12px] text-zinc-100 outline-none placeholder:text-zinc-500" />
      </label>
      <div className="overflow-x-auto rounded-xl border border-zinc-700 bg-zinc-950/95 shadow-sm" role="region" aria-label="Free AI provider listings" tabIndex={0}>
        <div className="min-w-[760px] min-[480px]:min-w-[440px]">
          <div className="grid grid-cols-[1.1fr_1.15fr_1.25fr_1fr_0.9fr] gap-1 border-b border-zinc-700 bg-zinc-900/80 px-2 py-1.5 text-[8px] font-bold uppercase tracking-wide text-zinc-500 sm:gap-3 sm:px-3 sm:py-2 sm:text-[10px]">
            <span>Provider</span><span>Free tier</span><span>Models</span><span>Best for</span><span>Availability</span>
          </div>
          <ul className="divide-y divide-zinc-700/60">
            {visible.map((provider) => {
              const statusColor = provider.status === 'Operational' ? 'bg-emerald-600' : provider.status === 'Partial' ? 'bg-amber-500' : provider.status === 'Unavailable' ? 'bg-rose-600' : 'bg-zinc-400';
              const modelNames = provider.modelNames.slice(0, 2);
              return (
                <li key={provider.slug} className="grid grid-cols-[1.1fr_1.15fr_1.25fr_1fr_0.9fr] items-start gap-1 px-2 py-1.5 transition hover:bg-emerald-50/50 sm:gap-3 sm:px-3 sm:py-3">
                  <div className="flex min-w-0 items-center gap-1">
                    <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded border border-zinc-700 bg-white text-[10px] font-extrabold sm:h-7 sm:w-7 sm:rounded-md sm:text-xs" style={{ color: provider.color }}>{provider.name.slice(0, 1)}</span>
                    <div className="min-w-0"><a href={`/providers/${provider.slug}`} className="block truncate text-[9px] font-bold text-zinc-50 hover:text-emerald-700 hover:underline sm:text-[12px]">{provider.name}</a><span className="text-[8px] text-zinc-500 sm:text-[10px]">{provider.modelCount} listed models</span></div>
                  </div>
                  <div className="min-w-0 space-y-1"><span className={`inline-block rounded px-1 py-0.5 text-[8px] font-bold sm:px-2 sm:text-[10px] ${provider.access === 'Recurring free' ? 'bg-emerald-100 text-emerald-800' : provider.access === 'Trial credit' ? 'bg-amber-100 text-amber-800' : 'bg-zinc-200 text-zinc-200'}`}>{provider.access}</span><p className="line-clamp-2 text-[8px] leading-3 text-zinc-400 sm:text-[10px] sm:leading-4" title={provider.note}>{provider.limits}</p></div>
                  <div className="min-w-0 text-[8px] leading-3 text-zinc-200 sm:text-[10px] sm:leading-4">{modelNames.length ? modelNames.join(', ') : 'No active model listings'}{provider.modelCount > modelNames.length ? `, +${provider.modelCount - modelNames.length} more` : ''}</div>
                  <div className="text-[8px] leading-3 text-zinc-400 sm:text-[10px] sm:leading-4">{provider.bestFor}</div>
                  <div className="min-w-0"><span className="inline-flex items-center gap-1 text-[8px] font-bold text-zinc-50 sm:gap-1.5 sm:text-[10px]"><span className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2 ${statusColor}`} />{provider.status}</span><span className="mt-0.5 block text-[8px] text-zinc-500 sm:text-[9px]">{dateLabel(provider.lastUpdate)}</span></div>
                </li>
              );
            })}
          </ul>
          {filtered.length === 0 ? <p className="px-4 py-8 text-center text-sm text-zinc-500">No provider matched that search.</p> : null}
        </div>
      </div>

      {!query.trim() && filtered.length > 4 ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
          className="text-[10px] font-bold text-emerald-700 hover:underline"
        >
          {showAll ? 'Show top providers' : `Show all ${filtered.length} providers`}
        </button>
      ) : null}

      {referralProviders.length > 0 ? (
        <aside className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2" aria-label="Provider referrals">
          <div className="min-w-0"><h2 className="text-[12px] font-extrabold text-zinc-50">Support FreeBench</h2><p className="text-[9px] leading-3 text-zinc-400">Referral links may earn us a commission at no extra cost to you.</p></div>
          <div className="flex flex-wrap gap-1.5">{referralProviders.map((provider) => <a key={provider.slug} href={provider.affiliateUrl!} rel="sponsored noopener noreferrer" className="rounded-md bg-emerald-700 px-2 py-1 text-[9px] font-bold text-white hover:bg-emerald-800">Try {provider.name} ↗</a>)}</div>
        </aside>
      ) : null}
      <p className="text-[10px] leading-4 text-zinc-500">Availability shows recent FreeBench endpoint probes when available. Unprobed providers do not have a confirmed live status. Free tier rules can vary by account and model.</p>
      {isDemoData ? <p className="text-[10px] text-amber-800">Seed snapshot · verify current terms with each provider.</p> : null}
    </section>
  );
}
