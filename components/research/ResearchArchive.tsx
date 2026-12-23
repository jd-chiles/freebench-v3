'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

interface ArchiveEntry { href: string; title: string; summary: string; kind: string; }

export function ResearchArchive({ entries }: { entries: ArchiveEntry[] }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const value = query.trim().toLocaleLowerCase();
    return value ? entries.filter((entry) => `${entry.title} ${entry.summary} ${entry.kind}`.toLocaleLowerCase().includes(value)) : entries;
  }, [entries, query]);

  return (
    <section aria-labelledby="research-archive" className="space-y-2 rounded-xl border border-zinc-700 bg-zinc-950/95 p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="research-archive" className="text-[14px] font-extrabold text-zinc-50">Research archive</h2><span className="text-[10px] text-zinc-500">Browse reports and data</span></div>
      <label className="flex h-9 items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-zinc-500"><Search aria-hidden="true" className="h-3.5 w-3.5" /><span className="sr-only">Search research</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={'Search research (e.g. “free tiers”, “availability”)'} className="h-full min-w-0 flex-1 bg-transparent text-xs text-zinc-100 outline-none placeholder:text-zinc-500" /></label>
      <ul className="divide-y divide-zinc-700/70">{filtered.map((entry) => <li key={entry.href} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><div><a href={entry.href} className="text-[11px] font-bold text-zinc-50 hover:text-emerald-700 hover:underline">{entry.title}</a><p className="mt-0.5 max-w-3xl text-[10px] text-zinc-500">{entry.summary}</p></div><span className="rounded bg-zinc-200 px-2 py-0.5 text-[9px] font-bold text-zinc-400">{entry.kind}</span></li>)}</ul>
      {filtered.length === 0 ? <p className="py-3 text-center text-xs text-zinc-500">No reports match that search.</p> : null}
    </section>
  );
}
