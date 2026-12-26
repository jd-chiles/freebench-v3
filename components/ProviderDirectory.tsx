'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { ProviderSlug } from '@/lib/supabase/types';

export interface ProviderDirectoryEntry {
  slug: ProviderSlug;
  name: string;
  tier: string;
  mode: string;
  limits: string;
  limitsHref: string | null;
  listings: number | null;
  lastObservedAt: string | null;
  modelNames: string[];
}

export function ProviderDirectory({ entries, historical }: { entries: ProviderDirectoryEntry[]; historical: boolean }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => entries.filter((entry) => `${entry.name} ${entry.slug} ${entry.modelNames.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())), [entries, query]);
  return <section className="provider-directory space-y-3" aria-labelledby="provider-comparison">
    <h2 id="provider-comparison" className="text-lg font-semibold text-zinc-100">Provider comparison</h2>
    <p className="text-sm leading-6 text-zinc-400">{historical ? 'Showing a historical catalog snapshot. ' : ''}Catalog sightings show what FreeBench listed, not live endpoint status. Limits link to provider documentation where available.</p>
    <label className="catalog-search"><span aria-hidden="true">⌕</span><span className="sr-only">Search providers and models</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={'Search providers (e.g. “Google”, “high rate limit”)'} /></label>
    <div className="table-scroll" role="region" aria-label="Provider access and limits" tabIndex={0}><table className="catalog-table"><thead><tr><th>Provider</th><th>Free tier</th><th>Models</th><th>Access</th><th>Catalog evidence</th></tr></thead><tbody>{filtered.map((entry) => <tr key={entry.slug}><th><Link href={`/providers/${entry.slug}`}><span className="model-mark">{entry.name.slice(0,1)}</span>{entry.name}</Link></th><td><span className={entry.tier === 'Trial credit' ? 'trial-badge' : 'free-badge'}>{entry.tier}</span><span className="block text-xs">{entry.limitsHref ? <a href={entry.limitsHref}>{entry.limits}</a> : entry.limits}</span></td><td className="model-list">{entry.modelNames.length ? entry.modelNames.slice(0, 3).join(', ') : 'No current listings'}</td><td>{entry.mode}</td><td>{entry.listings === null ? '—' : `${entry.listings} listed`}<span className="block text-xs">{entry.lastObservedAt ? `Last seen ${new Date(entry.lastObservedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}` : 'No catalog sighting'}</span></td></tr>)}</tbody></table></div>
    {filtered.length === 0 && <p className="empty-catalog">No providers match. <button type="button" onClick={() => setQuery('')}>Clear search</button></p>}
  </section>;
}
