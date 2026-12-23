'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Activity, Braces, Layers3 } from 'lucide-react';
import type { LeaderboardModel } from '@/lib/supabase/types';
import { formatScore } from '@/lib/format';

const categories = ['Overview', 'Chat', 'Reasoning', 'Coding', 'Math', 'Knowledge'] as const;
type Category = (typeof categories)[number];

function scoreFor(model: LeaderboardModel, category: Category) {
  switch (category) {
    case 'Chat': return model.livebench_global;
    case 'Reasoning': return model.livebench_reasoning;
    case 'Coding': return model.livebench_coding;
    case 'Math': return model.livebench_math;
    case 'Knowledge': return model.livebench_data;
    default: return model.freebench_score;
  }
}

export function BenchmarkOverview({ models }: { models: LeaderboardModel[] }) {
  const [category, setCategory] = useState<Category>('Overview');
  const ranked = useMemo(() => models
    .map((model) => ({ model, score: scoreFor(model, category) }))
    .filter((entry): entry is { model: LeaderboardModel; score: number } => typeof entry.score === 'number' && Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5), [category, models]);
  const covered = models.filter((model) => model.benchmark_coverage > 0).length;
  const full = models.filter((model) => model.benchmark_coverage >= 3).length;

  return (
    <section className="space-y-3" aria-labelledby="benchmark-overview">
      <h2 id="benchmark-overview" className="sr-only">Benchmark methodology and current results</h2>
      <div className="flex flex-wrap gap-1.5" aria-label="Benchmark category">
        {categories.map((item) => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold ${category === item ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-emerald-700 hover:text-zinc-100'}`}>{item}</button>)}
      </div>

      <div className="grid gap-2 min-[480px]:grid-cols-[0.92fr_1.48fr] sm:gap-3">
        <article className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 shadow-sm sm:p-4">
          <h2 className="text-[14px] font-extrabold text-zinc-50">What we measure</h2>
          <p className="mt-1 text-[10px] text-zinc-500">Independent public benchmarks and reproducible endpoint evaluations.</p>
          <div className="mt-4 space-y-3 text-[11px] leading-4">
            <div><h3 className="flex items-center gap-1.5 font-bold text-zinc-50"><Activity aria-hidden="true" className="h-3.5 w-3.5 text-emerald-700" /> Conversational ability</h3><p className="mt-0.5 text-zinc-400">LiveBench evaluates reasoning, coding, math, language, and data analysis with frequently refreshed questions.</p></div>
            <div><h3 className="flex items-center gap-1.5 font-bold text-zinc-50"><Braces aria-hidden="true" className="h-3.5 w-3.5 text-amber-700" /> Tool calling</h3><p className="mt-0.5 text-zinc-400">BFCL measures function-call accuracy; endpoint support still depends on provider implementation.</p></div>
            <div><h3 className="flex items-center gap-1.5 font-bold text-zinc-50"><Layers3 aria-hidden="true" className="h-3.5 w-3.5 text-cyan-700" /> Agent work</h3><p className="mt-0.5 text-zinc-400">Aider, SWE-bench Verified, and qualified FreeBench runs provide separate coding evidence.</p></div>
          </div>
        </article>

        <article className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 shadow-sm sm:p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[14px] font-extrabold text-zinc-50">Current benchmark results</h2><span className="text-[10px] text-zinc-500">higher is better · evidence source varies by metric</span></div>
          {ranked.length ? <ol className="mt-4 space-y-3">{ranked.map(({ model, score }, index) => <li key={model.canonical_id} className="grid grid-cols-[112px_1fr_32px] items-center gap-2 text-[11px]"><Link className="truncate font-semibold text-zinc-200 hover:text-emerald-700 hover:underline" href={`/models/${encodeURIComponent(model.canonical_id)}`}>{model.display_name}</Link><span className="h-2 overflow-hidden rounded-full bg-zinc-200"><span className={`block h-full rounded-full ${index === 0 ? 'bg-emerald-700' : 'bg-amber-400'}`} style={{ width: `${Math.max(0, Math.min(100, score))}%` }} /></span><strong className="text-right tabular-nums text-zinc-50">{formatScore(score)}</strong></li>)}</ol> : <p className="mt-5 text-sm text-zinc-500">No scores are available for this category yet.</p>}
          <p className="mt-4 text-[10px] text-zinc-500">Each score retains its own benchmark definition; different sources are not treated as interchangeable.</p>
        </article>
      </div>

      <div className="grid gap-3 min-[480px]:grid-cols-2">
        <article className="rounded-lg border border-zinc-700 bg-zinc-950/90 p-3"><h3 className="text-[12px] font-extrabold text-zinc-50">Benchmark coverage</h3><p className="mt-2 text-[11px] text-zinc-400">{covered} of {models.length} listed models have benchmark evidence; {full} have coverage across all three composite pillars.</p><div className="mt-2 flex gap-3 text-[10px] font-bold text-amber-800"><span>{categories.length - 1} categories</span><span>{covered} models</span></div></article>
        <article className="rounded-lg border border-zinc-700 bg-zinc-950/90 p-3"><h3 className="text-[12px] font-extrabold text-zinc-50">Provenance</h3><ul className="mt-2 space-y-1 text-[10px] text-emerald-700"><li><a className="hover:underline" href="https://livebench.ai/">LiveBench public results ↗</a></li><li><a className="hover:underline" href="https://gorilla.cs.berkeley.edu/leaderboard.html">Berkeley Function Calling Leaderboard ↗</a></li><li><Link className="hover:underline" href="/research/benchmark-evidence">FreeBench evidence records ↗</Link></li></ul></article>
      </div>
    </section>
  );
}
