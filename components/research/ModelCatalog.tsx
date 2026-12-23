'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChevronDown, RotateCcw, Search } from 'lucide-react';
import { ProviderBadge } from '@/components/ProviderBadge';
import { formatContextWindow, formatScore } from '@/lib/format';
import type { LeaderboardModel } from '@/lib/supabase/types';

interface ProviderOption {
  slug: string;
  name: string;
}

interface ModelCatalogProps {
  models: LeaderboardModel[];
  providerOptions: ProviderOption[];
  isDemoData: boolean;
}

const taskFilters = ['All tasks', 'Chat', 'Coding', 'Reasoning', 'Writing', 'Vision'] as const;
const moreTaskFilters = ['Math', 'Tool calling', 'Long context', 'Open weights'] as const;
type TaskFilter = (typeof taskFilters)[number] | (typeof moreTaskFilters)[number];

function hasTask(model: LeaderboardModel, task: TaskFilter): boolean {
  switch (task) {
    case 'Coding': return model.agentic_coding_score !== null || model.livebench_coding !== null || model.aider_polyglot != null;
    case 'Reasoning': return model.livebench_reasoning !== null || model.fb_eval_reasoning != null;
    case 'Math': return model.livebench_math !== null;
    case 'Tool calling': return model.supports_tools === true;
    case 'Long context': return (model.context_window ?? 0) >= 128_000;
    case 'Open weights': return model.is_open_weights === true;
    case 'Vision': return model.supports_vision === true;
    default: return true;
  }
}

function tierLabel(model: LeaderboardModel): string {
  return model.providers.some((provider) => provider.tier_type === 'always_free')
    ? 'Free'
    : model.providers.some((provider) => provider.tier_type === 'trial_credit')
      ? 'Trial'
      : 'Paid API';
}

export function ModelCatalog({ models, providerOptions, isDemoData }: ModelCatalogProps) {
  const [query, setQuery] = useState('');
  const [task, setTask] = useState<TaskFilter>('All tasks');
  const [provider, setProvider] = useState('all');
  const [tier, setTier] = useState('all');
  const [context, setContext] = useState('all');
  const [sort, setSort] = useState('score');
  const [moreOpen, setMoreOpen] = useState(false);

  const visibleModels = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return models
      .filter((model) => {
        const searchable = [
          model.display_name,
          model.family ?? '',
          model.canonical_id,
          formatContextWindow(model.context_window),
          model.supports_tools ? 'tools tool calling' : '',
          model.supports_vision ? 'vision' : '',
          model.agentic_coding_score !== null || model.livebench_coding !== null ? 'coding' : '',
          model.livebench_reasoning !== null ? 'reasoning' : '',
          model.providers.map((offer) => offer.provider_slug).join(' '),
        ].join(' ').toLocaleLowerCase();
        if (normalizedQuery && !searchable.includes(normalizedQuery)) return false;
        if (!hasTask(model, task)) return false;
        if (provider !== 'all' && !model.providers.some((offer) => offer.provider_slug === provider)) return false;
        if (tier !== 'all' && !model.providers.some((offer) => offer.tier_type === tier)) return false;
        if (context === '128k' && (model.context_window ?? 0) < 128_000) return false;
        if (context === '1m' && (model.context_window ?? 0) < 1_000_000) return false;
        return true;
      })
      .sort((a, b) => sort === 'name'
        ? a.display_name.localeCompare(b.display_name)
        : (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
  }, [context, models, provider, query, sort, task, tier]);

  function resetFilters() {
    setQuery('');
    setTask('All tasks');
    setProvider('all');
    setTier('all');
    setContext('all');
    setSort('score');
    setMoreOpen(false);
  }

  return (
    <section className="space-y-2.5" aria-label="Free model catalog">
      <label className="flex h-10 items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950/90 px-3 text-zinc-500 shadow-sm min-[480px]:h-7">
        <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="sr-only">Search models</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={'Search models (e.g. “Llama”, “coding”, “128k context”)'} className="h-full min-w-0 flex-1 bg-transparent text-[12px] text-zinc-100 outline-none placeholder:text-zinc-500" />
        <kbd className="hidden rounded border border-zinc-700 bg-zinc-900 px-1 text-[10px] text-zinc-500 sm:block">/</kbd>
      </label>

      <div className="flex flex-wrap items-center gap-1 min-[480px]:gap-1.5" aria-label="Filter by task">
        <span className="mr-1 text-[11px] font-bold text-zinc-200">Task</span>
        {taskFilters.map((label) => (
          <button key={label} type="button" title={label === 'Writing' ? 'Writing quality is not benchmarked in the current evidence; all text models are eligible.' : undefined} aria-pressed={task === label} onClick={() => setTask(label)} className={`rounded-full border px-2 py-1 text-[10px] font-semibold transition min-[480px]:px-2 min-[480px]:py-0.5 min-[480px]:text-[9px] sm:px-3 sm:text-[11px] ${task === label ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-zinc-700 bg-zinc-950/80 text-zinc-400 hover:border-emerald-700 hover:text-zinc-100'}`}>
            {label}
          </button>
        ))}
        <div className="relative">
          <button type="button" aria-label="More task filters" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)} className={`inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-950/80 px-2 py-1 text-[10px] font-semibold text-zinc-400 hover:border-emerald-700 hover:text-zinc-100 min-[480px]:py-0.5 min-[480px]:text-[9px] sm:px-3 sm:text-[11px] ${moreTaskFilters.includes(task as (typeof moreTaskFilters)[number]) ? 'border-emerald-700 text-emerald-700' : ''}`}>
            {moreTaskFilters.includes(task as (typeof moreTaskFilters)[number]) ? task : 'More'}<ChevronDown aria-hidden="true" className="h-3 w-3" />
          </button>
          {moreOpen ? <div role="group" aria-label="More task filters" className="absolute left-0 top-full z-20 mt-1 grid min-w-32 rounded-lg border border-zinc-700 bg-white p-1 shadow-lg">{moreTaskFilters.map((label) => <button key={label} type="button" aria-pressed={task === label} onClick={() => { setTask(label); setMoreOpen(false); }} className={`rounded px-2 py-1.5 text-left text-[11px] ${task === label ? 'bg-emerald-100 font-bold text-emerald-900' : 'text-zinc-300 hover:bg-zinc-900'}`}>{label}</button>)}</div> : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-zinc-700/70 pb-3 text-[11px] min-[480px]:flex-nowrap min-[480px]:gap-x-1 min-[480px]:pb-2">
        <label className="flex items-center gap-1.5 font-bold text-zinc-200">Provider
          <select value={provider} onChange={(event) => setProvider(event.target.value)} className="rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-medium text-zinc-200 outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 min-[480px]:w-[92px] min-[480px]:px-1.5 min-[480px]:py-1 min-[480px]:text-[9px]">
            <option value="all">All providers</option>
            {providerOptions.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          </select>
        </label>
        <label className="ml-1 flex items-center gap-1.5 font-bold text-zinc-200">Free tier
          <select value={tier} onChange={(event) => setTier(event.target.value)} className="rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-medium text-zinc-200 outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 min-[480px]:w-[48px] min-[480px]:px-1 min-[480px]:py-1 min-[480px]:text-[9px]">
            <option value="all">Any</option><option value="always_free">Recurring free</option><option value="trial_credit">Trial credit</option>
          </select>
        </label>
        <label className="ml-1 flex items-center gap-1.5 font-bold text-zinc-200">Context length
          <select value={context} onChange={(event) => setContext(event.target.value)} className="rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-medium text-zinc-200 outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 min-[480px]:w-[52px] min-[480px]:px-1 min-[480px]:py-1 min-[480px]:text-[9px]">
            <option value="all">Any</option><option value="128k">128K+</option><option value="1m">1M+</option>
          </select>
        </label>
        <button type="button" onClick={resetFilters} className="ml-auto inline-flex items-center gap-1 text-emerald-700 hover:underline"><RotateCcw className="h-3 w-3" /> Reset</button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <p className="text-zinc-500"><strong className="font-bold text-zinc-50">{visibleModels.length}</strong> models{isDemoData ? ' · seed snapshot' : ''}</p>
        <label className="flex items-center gap-1.5 text-zinc-500">Sort:
          <select value={sort} onChange={(event) => setSort(event.target.value)} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-semibold text-zinc-50 outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"><option value="score">Benchmark (overall)</option><option value="name">Name (A–Z)</option></select>
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-700 bg-zinc-950/95 shadow-sm" role="region" aria-label="Model results" tabIndex={0}>
        <table className="atlas-compact-table w-full min-w-[440px] table-fixed border-collapse text-left text-[10px] sm:min-w-[720px] sm:text-[11px]">
          <colgroup><col className="w-[27%]" /><col className="w-[16%]" /><col className="w-[12%]" /><col className="w-[11%]" /><col className="w-[18%]" /><col className="w-[16%]" /></colgroup>
          <thead className="border-b border-zinc-700 bg-zinc-900/80 text-[10px] font-bold uppercase tracking-wide text-zinc-500 min-[480px]:text-[8px]">
            <tr><th className="whitespace-nowrap px-3 py-2.5">Model</th><th className="whitespace-nowrap px-3 py-2.5">Provider</th><th className="whitespace-nowrap px-3 py-2.5">Free tier</th><th className="whitespace-nowrap px-3 py-2.5">Context</th><th className="whitespace-nowrap px-3 py-2.5">Benchmark ↑</th><th className="whitespace-nowrap px-3 py-2.5">Updated</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-700/60">
            {visibleModels.map((model) => {
              const primary = model.providers[0];
              const score = model.freebench_score;
              return (
                <tr key={model.canonical_id} className="transition hover:bg-emerald-50/50">
                  <th scope="row" className="px-3 py-2.5 font-semibold text-zinc-50"><Link href={`/models/${encodeURIComponent(model.canonical_id)}`} className="hover:text-emerald-700 hover:underline">{model.display_name}</Link></th>
                  <td className="px-3 py-2.5">{primary ? <ProviderBadge offering={primary} compact /> : <span className="text-zinc-500">—</span>}</td>
                  <td className="px-3 py-2.5"><span className={`rounded px-2 py-0.5 font-bold ${tierLabel(model) === 'Free' ? 'bg-emerald-100 text-emerald-800' : tierLabel(model) === 'Trial' ? 'bg-amber-100 text-amber-800' : 'bg-zinc-200 text-zinc-200'}`}>{tierLabel(model)}</span></td>
                  <td className="px-3 py-2.5 tabular-nums text-zinc-400">{formatContextWindow(model.context_window)}</td>
                  <td className="px-1 py-2 min-[480px]:px-1.5 sm:px-3 sm:py-2.5"><span className="flex min-w-0 items-center gap-1 sm:min-w-[125px] sm:gap-2"><strong className="w-7 shrink-0 text-right tabular-nums text-zinc-50 sm:w-8">{score === null ? '—' : formatScore(score)}</strong>{score === null ? null : <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-200"><span className="block h-full rounded-full bg-emerald-600" style={{ width: `${Math.max(0, Math.min(100, score))}%` }} /></span>}</span></td>
                  <td className="px-3 py-2.5 text-zinc-500">{new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(model.updated_at))}</td>
                </tr>
              );
            })}
            {visibleModels.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-zinc-500">No models match these filters. <button type="button" onClick={resetFilters} className="font-semibold text-emerald-700 underline">Reset filters</button></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-zinc-500">Free tiers have provider limits. Benchmark scores are shown only when evidence is available.</p>
    </section>
  );
}
