'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CodeXml, KeyRound, MessageSquareText, Terminal } from 'lucide-react';
import { GUIDES, guideHref } from './content';

const taskFilters = ['All', 'Coding', 'Chat', 'Writing', 'Research'] as const;
type Task = (typeof taskFilters)[number];

function matchesTask(guide: (typeof GUIDES)[number], task: Task) {
  const text = `${guide.title} ${guide.summary} ${guide.access}`.toLocaleLowerCase();
  if (task === 'All') return true;
  if (task === 'Coding') return /coding|code|agent|repository|terminal|ide/.test(text);
  if (task === 'Chat') return /chat|conversation/.test(text);
  if (task === 'Writing') return /writing|editorial|content/.test(text);
  return false;
}

const starters = [
  { title: 'Set up a free API', detail: 'Create an account, choose a model, and make a first request.', href: '/providers', icon: KeyRound, time: '5 min' },
  { title: 'Use free AI in VS Code', detail: 'Connect Kilo Code to a free model and check its current limits.', href: '/guides/kilo', icon: CodeXml, time: '8 min' },
  { title: 'Choose free AI for chat', detail: 'Compare chat-ready models by provider, context, and benchmark evidence.', href: '/models', icon: MessageSquareText, time: '6 min' },
];

export function GuideExplorer() {
  const [task, setTask] = useState<Task>('All');
  const [platform, setPlatform] = useState('all');
  const [guideSlug, setGuideSlug] = useState(GUIDES[0]?.slug ?? '');
  const [commandIndex, setCommandIndex] = useState(0);

  const visible = useMemo(() => GUIDES.filter((guide) => matchesTask(guide, task) && (platform === 'all' || guide.agent === platform)), [platform, task]);
  const selectedGuide = visible.find((guide) => guide.slug === guideSlug) ?? visible[0] ?? GUIDES[0];
  const commands = selectedGuide?.steps.filter((step) => step.command) ?? [];
  const activeCommand = commands[Math.min(commandIndex, Math.max(0, commands.length - 1))];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1 min-[480px]:flex-nowrap min-[480px]:gap-1.5">
        <span className="mr-1 text-[11px] font-bold text-zinc-200">Task</span>
        {taskFilters.map((item) => <button key={item} type="button" aria-pressed={task === item} onClick={() => setTask(item)} className={`rounded-full border px-2 py-1 text-[9px] font-semibold sm:px-3 sm:text-[10px] ${task === item ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-emerald-700 hover:text-zinc-100'}`}>{item}</button>)}
        <label className="ml-auto flex shrink-0 items-center gap-1 text-[9px] font-bold text-zinc-200 sm:gap-2 sm:text-[10px]">Platform
          <select value={platform} onChange={(event) => { setPlatform(event.target.value); setGuideSlug(''); setCommandIndex(0); }} className="w-[83px] rounded-full border border-zinc-700 bg-zinc-950 px-1 py-1.5 font-medium text-zinc-200 sm:w-auto sm:px-3"><option value="all">All platforms</option>{Array.from(new Set(GUIDES.map((guide) => guide.agent))).map((agent) => <option key={agent} value={agent}>{agent}</option>)}</select>
        </label>
      </div>

      <section aria-labelledby="get-started-heading" className="space-y-2">
        <h2 id="get-started-heading" className="text-[14px] font-extrabold text-zinc-50">Get started</h2>
        <ul className="grid gap-2 min-[480px]:grid-cols-3 sm:gap-2.5">{starters.map(({ title, detail, href, icon: Icon, time }) => <li key={title}><Link href={href} className="group block h-full rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 shadow-sm transition hover:border-emerald-600 sm:p-3"><span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 text-amber-800 sm:h-7 sm:w-7"><Icon aria-hidden="true" className="h-3.5 w-3.5 sm:h-4 sm:w-4" /></span><h3 className="mt-2 text-[10px] font-extrabold text-zinc-50 sm:text-[12px]">{title}</h3><p className="mt-1 text-[8px] leading-3 text-zinc-400 sm:text-[10px] sm:leading-4">{detail}</p><span className="mt-2 inline-flex items-center gap-1 text-[8px] font-bold text-zinc-500 sm:text-[9px]">{time}<ArrowRight aria-hidden="true" className="h-3 w-3 text-emerald-700 transition group-hover:translate-x-0.5" /></span></Link></li>)}</ul>
      </section>

      {selectedGuide ? (
        <section className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2.5 shadow-sm sm:p-4" aria-labelledby="featured-guide-title">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-800"><BookOpen aria-hidden="true" className="h-3.5 w-3.5" /> Step-by-step setup</span><span className="text-[10px] text-zinc-500">{selectedGuide.agent} · reviewed {selectedGuide.reviewed}</span></div>
          <h2 id="featured-guide-title" className="mt-2 text-[16px] font-extrabold text-zinc-50"><Link href={guideHref(selectedGuide)} className="hover:text-emerald-700 hover:underline">{selectedGuide.title}</Link></h2>
          <p className="mt-1 max-w-4xl text-[11px] leading-4 text-zinc-400">{selectedGuide.summary}</p>
          <div className="mt-3 grid gap-2 min-[480px]:grid-cols-[1.1fr_0.9fr] sm:gap-3">
            <ol className="space-y-2">{selectedGuide.steps.slice(0, 4).map((step, index) => <li key={step.title} className="flex gap-2 text-[10px] leading-4"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-200 font-extrabold text-amber-900">{index + 1}</span><span><strong className="text-zinc-50">{step.title}</strong><span className="mt-0.5 block text-zinc-400">{step.detail}</span></span></li>)}</ol>
            <div className="overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900/80">
              {commands.length > 0 ? <div className="flex border-b border-zinc-700">{commands.map((step, index) => <button key={step.title} type="button" aria-pressed={Math.min(commandIndex, commands.length - 1) === index} onClick={() => setCommandIndex(index)} className={`px-3 py-2 text-[10px] font-bold ${Math.min(commandIndex, commands.length - 1) === index ? 'bg-emerald-100 text-emerald-900' : 'text-zinc-500'}`}>{index === 0 ? 'Setup' : `Step ${index + 1}`}</button>)}</div> : null}
              <div className="flex items-center gap-1.5 px-3 pt-2 text-[9px] font-bold text-zinc-500"><Terminal aria-hidden="true" className="h-3 w-3" /> {activeCommand?.title ?? 'Verification'}</div>
              <pre className="overflow-x-auto p-3 text-[10px] leading-4 text-emerald-800"><code>{activeCommand?.command ?? selectedGuide.verification}</code></pre>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-zinc-700 pt-3 text-[10px]"><Link href={guideHref(selectedGuide)} className="rounded-md bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800">View full guide →</Link><span className="ml-auto text-zinc-500">More guides:</span>{visible.slice(0, 3).map((guide) => <button key={guide.slug} type="button" onClick={() => { setGuideSlug(guide.slug); setCommandIndex(0); }} className="font-semibold text-emerald-700 hover:underline">{guide.agent}</button>)}<Link href="/research" className="font-semibold text-emerald-700 hover:underline">All guides &amp; research →</Link></div>
        </section>
      ) : (
        <div className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-5 text-center text-sm text-zinc-400">No published guide matches this task yet. <Link href="/research" className="font-semibold text-emerald-700 underline">Browse FreeBench research</Link>.</div>
      )}
    </div>
  );
}
