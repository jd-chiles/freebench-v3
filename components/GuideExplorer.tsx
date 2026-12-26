'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { guideHref, type Guide } from '@/app/guides/content';

export function GuideExplorer({ guides }: { guides: readonly Guide[] }) {
  const [task, setTask] = useState('All');
  const [provider, setProvider] = useState('All');
  const [selected, setSelected] = useState(guides[0]?.slug ?? '');
  const [stepIndex, setStepIndex] = useState(0);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const providers = [...new Set(guides.map((guide) => guide.agent))];
  const matching = useMemo(() => guides.filter((guide) => (provider === 'All' || guide.agent === provider) && (task === 'All' || `${guide.title} ${guide.summary}`.toLowerCase().includes(task.toLowerCase()))), [guides, provider, task]);
  const guide = guides.find((item) => item.slug === selected && matching.includes(item)) ?? matching[0];
  const step = guide?.steps[Math.min(stepIndex, (guide.steps.length || 1) - 1)];

  async function copyCommand() {
    if (!step?.command) return;
    try {
      await navigator.clipboard.writeText(step.command);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  }

  return <div className="guide-explorer space-y-5">
    <div className="guide-filters flex flex-wrap items-center gap-3"><span>Task</span>{['All','Coding','Chat','Research'].map((item) => <button type="button" key={item} aria-pressed={task === item} className={task === item ? 'selected' : ''} onClick={() => { setTask(item); setStepIndex(0); }}>{item}</button>)}<label>Provider <select value={provider} onChange={(event) => { setProvider(event.target.value); setStepIndex(0); }}><option>All</option>{providers.map((name) => <option key={name}>{name}</option>)}</select></label></div>
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{matching.map((item) => <li key={item.slug}><button type="button" aria-pressed={guide?.slug === item.slug} className="guide-card" onClick={() => { setSelected(item.slug); setStepIndex(0); setCopyState('idle'); }}><span className="guide-icon" aria-hidden="true">{item.agent.slice(0,1)}</span><strong>{item.agent}</strong><span>{item.summary}</span></button></li>)}</ul>
    {guide && step ? <section className="guide-walkthrough rounded-xl border border-zinc-800 bg-zinc-900/50 p-5" aria-labelledby="walkthrough-title"><div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-emerald-300">Step-by-step</p><h2 id="walkthrough-title" className="text-xl font-semibold text-zinc-50">{guide.title}</h2></div><Link href={guideHref(guide)}>Full guide →</Link></div><div className="grid gap-5 md:grid-cols-[1fr_1fr]"><ol className="space-y-2">{guide.steps.map((item, index) => <li key={item.title}><button type="button" aria-current={index === stepIndex ? 'step' : undefined} className={`guide-step ${index === stepIndex ? 'active' : ''}`} onClick={() => { setStepIndex(index); setCopyState('idle'); }}><span>{index + 1}</span><span><strong>{item.title}</strong><small>{item.detail}</small></span></button></li>)}</ol><div className="guide-code"><div className="mb-3 flex items-center justify-between gap-3"><strong>{step.title}</strong>{step.command && <button type="button" onClick={copyCommand}>{copyState === 'copied' ? 'Copied' : 'Copy command'}</button>}</div>{step.command ? <pre><code>{step.command}</code></pre> : <p>{step.detail}</p>}{copyState === 'error' && <p role="status" className="mt-2 text-sm">Clipboard access failed. Select and copy the command manually.</p>}</div></div></section> : <p>No guides match these filters. <button type="button" onClick={() => { setTask('All'); setProvider('All'); }}>Reset filters</button></p>}
  </div>;
}
