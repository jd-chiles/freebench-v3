import Link from 'next/link';
import { CalendarClock, Wrench, Eye, Brain } from 'lucide-react';
import { ProviderBadge } from '@/components/ProviderBadge';
import { formatContextWindow, formatScore } from '@/lib/format';
import { getProvidersConfig } from '@/lib/providers/types';
import type { LeaderboardModel, ProviderOffering } from '@/lib/supabase/types';

const axes = [
  { label: 'Chat', get: (model: LeaderboardModel) => model.livebench_global },
  { label: 'Reasoning', get: (model: LeaderboardModel) => model.livebench_reasoning },
  { label: 'Coding', get: (model: LeaderboardModel) => model.livebench_coding },
  { label: 'Math', get: (model: LeaderboardModel) => model.livebench_math },
  { label: 'Knowledge', get: (model: LeaderboardModel) => model.livebench_data },
  { label: 'Tools', get: (model: LeaderboardModel) => model.bfcl_overall },
] as const;

function radarPoints(values: number[], scale: number, radius: number, cx: number, cy: number) {
  return values.map((value, index) => {
    const angle = (-Math.PI / 2) + (index * Math.PI * 2 / values.length);
    const distance = radius * Math.max(0, Math.min(1, value / scale));
    return `${cx + Math.cos(angle) * distance},${cy + Math.sin(angle) * distance}`;
  }).join(' ');
}

function BenchmarkRadar({ model }: { model: LeaderboardModel }) {
  const values = axes.map((axis) => axis.get(model));
  const available = values.flatMap((value) => typeof value === 'number' && Number.isFinite(value) ? [value] : []);
  if (!available.length) return <p className="py-8 text-center text-[11px] text-zinc-500">No category scores are available for this model.</p>;
  const chartValues = values.map((value) => typeof value === 'number' ? value : 0);
  const cx = 110;
  const cy = 94;
  const radius = 60;

  return (
    <figure className="relative mx-auto max-w-[270px]" aria-labelledby="model-radar-caption">
      <svg viewBox="0 0 220 190" role="img" aria-labelledby="radar-title radar-description" className="mx-auto w-full max-w-[250px] overflow-visible">
        <title id="radar-title">{`Benchmark profile for ${model.display_name}`}</title>
        <desc id="radar-description">Category scores from LiveBench and BFCL where available, on their published 0 to 100 scales.</desc>
        {[0.25, 0.5, 0.75, 1].map((fraction) => <polygon key={fraction} points={radarPoints(Array(6).fill(fraction * 100), 100, radius, cx, cy)} fill="none" stroke="#d2dedc" strokeWidth="1" />)}
        {axes.map((axis, index) => { const angle = (-Math.PI / 2) + (index * Math.PI * 2 / axes.length); return <line key={axis.label} x1={cx} y1={cy} x2={cx + Math.cos(angle) * radius} y2={cy + Math.sin(angle) * radius} stroke="#d2dedc" strokeWidth="1" />; })}
        <polygon points={radarPoints(chartValues, 100, radius, cx, cy)} fill="#0b837c" fillOpacity="0.2" stroke="#06736d" strokeWidth="2" />
        {chartValues.map((value, index) => { const angle = (-Math.PI / 2) + (index * Math.PI * 2 / axes.length); const distance = radius * Math.max(0, Math.min(1, value / 100)); return <circle key={axes[index]?.label ?? `axis-${index}`} cx={cx + Math.cos(angle) * distance} cy={cy + Math.sin(angle) * distance} r="2.5" fill="#06736d" />; })}
        {axes.map((axis, index) => { const angle = (-Math.PI / 2) + (index * Math.PI * 2 / axes.length); const x = cx + Math.cos(angle) * 79; const y = cy + Math.sin(angle) * 79; const value = values[index]; return <text key={axis.label} x={x} y={y} textAnchor={x < cx - 12 ? 'end' : x > cx + 12 ? 'start' : 'middle'} dominantBaseline="middle" fill="#294e53" fontSize="8" fontWeight="600">{axis.label}{typeof value === 'number' ? ` ${formatScore(value, 0)}` : ''}</text>; })}
      </svg>
      <figcaption id="model-radar-caption" className="sr-only">Category profile from LiveBench and BFCL. Unavailable categories are shown as zero only for the polygon; values are omitted from labels where data is missing.</figcaption>
      <dl className="sr-only absolute left-0 top-0" aria-label={`Published benchmark scores for ${model.display_name}`}>
        {axes.map((axis) => <div key={axis.label}><dt>{axis.label}</dt><dd>{formatScore(axis.get(model))}</dd></div>)}
      </dl>
    </figure>
  );
}

export function ModelDetailSnapshot({ model, offering, updatedAt }: { model: LeaderboardModel; offering: ProviderOffering | null; updatedAt: string }) {
  const config = offering ? getProvidersConfig()[offering.provider_slug] : null;
  const sources = [model.eci_score !== null ? 'Epoch ECI' : null, model.livebench_global !== null ? 'LiveBench' : null, model.bfcl_overall !== null ? 'BFCL' : null, typeof model.fb_eval_score === 'number' ? 'FreeBench Eval' : null].filter(Boolean);
  const useCases = [model.supports_tools ? 'Tool use' : null, model.supports_vision ? 'Vision' : null, model.livebench_coding !== null || model.agentic_coding_score !== null ? 'Coding' : null].filter(Boolean);

  return (
    <section className="grid gap-2 min-[480px]:grid-cols-[minmax(0,0.95fr)_minmax(0,1.2fr)_minmax(0,0.85fr)] sm:gap-3" aria-label={`${model.display_name} model profile`}>
      <div className="space-y-2">
      <article className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 text-[9px] shadow-sm sm:p-3.5 sm:text-[10px]">
        <h2 className="text-[10px] font-extrabold text-zinc-50 sm:text-[12px]">API access (free tier)</h2>
        {offering && config ? <div className="mt-2 space-y-2 text-[10px]">
          <div className="flex items-center justify-between gap-2"><span className="text-zinc-500">Provider</span><ProviderBadge offering={offering} compact /></div>
          <div className="flex justify-between gap-2"><span className="text-zinc-500">Rate limit</span><strong className="text-right text-zinc-200">{offering.rpm_limit}</strong></div>
          <div className="flex justify-between gap-2"><span className="text-zinc-500">Daily limit</span><strong className="text-right text-zinc-200">{offering.rpd_limit}</strong></div>
          <div className="flex justify-between gap-2"><span className="text-zinc-500">Context length</span><strong className="text-right text-zinc-200">{formatContextWindow(offering.context_window ?? model.context_window)}</strong></div>
          <div className="flex justify-between gap-2"><span className="text-zinc-500">Endpoint</span><code className="max-w-[160px] truncate text-right text-zinc-200">{offering.provider_model_id}</code></div>
          <a href={config.signup_url} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-md bg-emerald-700 px-2.5 py-1.5 font-bold text-white hover:bg-emerald-800">Get API access ↗</a>
        </div> : <p className="mt-2 text-[10px] text-zinc-500">No free API offering is present in the current catalog snapshot.</p>}
      </article>

      <article className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 text-[9px] shadow-sm sm:p-3.5 sm:text-[10px]">
        <h2 className="text-[10px] font-extrabold text-zinc-50 sm:text-[12px]">Model at a glance</h2>
        <dl className="mt-1.5 grid grid-cols-[78px_1fr] gap-y-1 text-[10px]"><dt className="text-zinc-500">Provider</dt><dd className="text-zinc-200">{config?.display_name ?? 'Multiple listed providers'}</dd><dt className="text-zinc-500">Free tier</dt><dd className="text-zinc-200">{offering?.tier_type === 'always_free' ? 'Yes' : offering?.tier_type === 'trial_credit' ? 'Trial credit' : offering ? 'Paid API' : 'Not listed'}</dd><dt className="text-zinc-500">Context length</dt><dd className="text-zinc-200">{formatContextWindow(model.context_window)}</dd><dt className="text-zinc-500">Use cases</dt><dd className="text-zinc-200">{useCases.length ? useCases.join(', ') : 'Not specified'}</dd></dl>
      </article>
      </div>

      <article className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 text-[9px] shadow-sm sm:p-3.5 sm:text-[10px]">
        <div className="flex items-center justify-between gap-2"><h2 className="text-[10px] font-extrabold text-zinc-50 sm:text-[12px]">Benchmark profile</h2><span className="text-[9px] text-zinc-500">higher is better</span></div>
        <BenchmarkRadar model={model} />
      </article>

      <article className="rounded-xl border border-zinc-700 bg-zinc-950/95 p-2 text-[9px] shadow-sm sm:p-3.5 sm:text-[10px]">
        <h2 className="text-[10px] font-extrabold text-zinc-50 sm:text-[12px]">Evidence &amp; metadata</h2>
        <dl className="mt-2 space-y-2 text-[9px] sm:text-[10px]"><div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1"><dt className="min-w-0 text-zinc-500">Benchmark sources</dt><dd className="min-w-0 break-words text-right font-semibold text-zinc-200">{sources.length ? sources.join(', ') : 'None recorded'}</dd></div><div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1"><dt className="min-w-0 text-zinc-500">Evidence coverage</dt><dd className="min-w-0 break-words text-right font-semibold text-zinc-200">{model.benchmark_coverage}/3 pillars</dd></div><div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1"><dt className="min-w-0 text-zinc-500"><CalendarClock aria-hidden="true" className="mr-1 inline h-3 w-3" />Last updated</dt><dd className="min-w-0 break-words text-right font-semibold text-zinc-200">{new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(updatedAt))}</dd></div></dl>
        <div className="mt-3 space-y-1 border-t border-zinc-700 pt-2.5 text-[10px] text-zinc-400">{model.supports_tools ? <p><Wrench aria-hidden="true" className="mr-1 inline h-3 w-3 text-emerald-700" />Provider declares tool support</p> : null}{model.supports_vision ? <p><Eye aria-hidden="true" className="mr-1 inline h-3 w-3 text-cyan-700" />Provider declares vision support</p> : null}<p><Brain aria-hidden="true" className="mr-1 inline h-3 w-3 text-amber-700" />Scores are from separate benchmark sources.</p></div>
        <Link href="/research/benchmark-evidence" className="mt-3 inline-block text-[10px] font-bold text-emerald-700 hover:underline">View evidence details →</Link>
      </article>
    </section>
  );
}
