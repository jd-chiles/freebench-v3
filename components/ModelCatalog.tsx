'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { LeaderboardModel } from '@/lib/supabase/types';
import { getProvidersConfig } from '@/lib/providers/types';
import { formatContextWindow, formatScore } from '@/lib/format';

export function ModelCatalog({ models }: { models: LeaderboardModel[] }) {
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState('');
  const [tier, setTier] = useState('');
  const [task, setTask] = useState('All tasks');
  const [sort, setSort] = useState<'score' | 'name'>('score');
  const providerNames = getProvidersConfig();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params.get('q') ?? '');
    setProvider(params.get('provider') ?? '');
    setTier(params.get('tier') ?? '');
    const selectedTask = params.get('task');
    if (['Chat', 'Coding', 'Reasoning', 'Writing', 'Vision'].includes(selectedTask ?? '')) setTask(selectedTask!);
    setSort(params.get('sort') === 'name' ? 'name' : 'score');
  }, []);
  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (provider) params.set('provider', provider);
    if (tier) params.set('tier', tier);
    if (task !== 'All tasks') params.set('task', task);
    if (sort !== 'score') params.set('sort', sort);
    const search = params.toString();
    window.history.replaceState(null, '', search ? `/models?${search}` : '/models');
  }, [provider, query, sort, task, tier]);
  const providers = useMemo(() => [...new Set(models.flatMap((m) => m.providers.map((p) => p.provider_slug)))].sort(), [models]);
  const rows = useMemo(() => models.filter((m) => {
    const matchesQuery = `${m.display_name} ${m.family ?? ''} ${m.canonical_id}`.toLowerCase().includes(query.toLowerCase());
    const offerings = provider ? m.providers.filter((p) => p.provider_slug === provider) : m.providers;
    const matchesTask = task === 'All tasks' || task === 'Chat' || (task === 'Vision' ? m.supports_vision : task === 'Coding' ? m.livebench_coding !== null : task === 'Reasoning' ? m.livebench_reasoning !== null : task === 'Writing' ? m.livebench_if !== null : m.livebench_data !== null);
    return matchesQuery && matchesTask && offerings.length > 0 && (!tier || offerings.some((p) => tier === 'recurring' ? p.tier_type === 'always_free' : p.tier_type === 'trial_credit'));
  }).sort((a, b) => sort === 'name' ? a.display_name.localeCompare(b.display_name) : (b.freebench_score ?? -1) - (a.freebench_score ?? -1)), [models, provider, query, sort, task, tier]);

  return <section className="catalog" aria-label="Model catalog">
    <label className="catalog-search"><span className="sr-only">Search models</span><span aria-hidden="true">⌕</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={'Search models (e.g. “Llama”, “coding”, “128k context”)'} /></label>
    <div className="catalog-filters"><div className="task-pills" aria-label="Browse by capability"><span>Task</span>{['All tasks','Chat','Coding','Reasoning','Writing','Vision'].map((item) => <button key={item} type="button" className={task === item ? 'selected' : ''} aria-pressed={task === item} onClick={() => setTask(item)}>{item}</button>)}</div>
      <label>Provider <select value={provider} onChange={(e) => setProvider(e.target.value)}><option value="">All providers</option>{providers.map((slug) => <option key={slug} value={slug}>{providerNames[slug as keyof typeof providerNames]?.display_name ?? slug}</option>)}</select></label>
      <label>Free tier <select value={tier} onChange={(e) => setTier(e.target.value)}><option value="">Any</option><option value="recurring">Recurring free</option><option value="trial">Trial credit</option></select></label>
      <button className="reset-filters" type="button" onClick={() => { setQuery(''); setProvider(''); setTier(''); setTask('All tasks'); setSort('score'); }}>Reset</button>
    </div>
    <div className="catalog-summary"><span>{rows.length} models</span><label>Sort: <select value={sort} onChange={(e) => setSort(e.target.value as 'score' | 'name')}><option value="score">Benchmark (overall)</option><option value="name">Name</option></select></label></div>
    <div className="table-scroll"><table className="catalog-table"><thead><tr><th>Model</th><th>Provider</th><th>Free tier</th><th>Context</th><th>Benchmark ↑</th><th>Updated</th></tr></thead><tbody>{rows.map((model) => { const offer = provider ? model.providers.find((p) => p.provider_slug === provider) : model.providers[0]; const providerName = offer ? providerNames[offer.provider_slug].display_name : '—'; return <tr key={model.canonical_id}><th><Link href={`/models/${encodeURIComponent(model.canonical_id)}`}><span className="model-mark">{model.family?.slice(0,1) ?? '◉'}</span>{model.display_name}</Link></th><td>{providerName}{model.providers.length > 1 && !provider ? <small> +{model.providers.length - 1}</small> : null}</td><td><span className="free-badge">{offer?.tier_type === 'trial_credit' ? 'Trial' : 'Free'}</span></td><td>{formatContextWindow(model.context_window)}</td><td><span className="score-value">{formatScore(model.freebench_score)}</span><span className="score-track"><span style={{ width: `${Math.max(2, Math.min(100, model.freebench_score ?? 0))}%` }} /></span></td><td>{new Date(model.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</td></tr>; })}</tbody></table></div>
    {rows.length === 0 && <p className="empty-catalog">No models match these filters. <button type="button" onClick={() => { setQuery(''); setProvider(''); setTier(''); setTask('All tasks'); }}>Clear filters</button></p>}
  </section>;
}
