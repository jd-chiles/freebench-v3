import type { ReactElement } from 'react';
import type { LeaderboardModel } from '@/lib/supabase/types';

const DIMENSIONS = [
  ['Coding', 'livebench_coding'],
  ['Reasoning', 'livebench_reasoning'],
  ['Math', 'livebench_math'],
  ['Instruction', 'livebench_if'],
  ['Knowledge', 'livebench_data'],
] as const;

export function ModelRadar({ model }: { model: Pick<LeaderboardModel, 'livebench_coding' | 'livebench_reasoning' | 'livebench_math' | 'livebench_if' | 'livebench_data'> }): ReactElement {
  const available = DIMENSIONS.flatMap(([label, key], index) => typeof model[key] === 'number' ? [{ label, value: model[key] as number, index }] : []);
  const point = (index: number, value: number) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / DIMENSIONS.length;
    const radius = Math.max(0, Math.min(100, value)) * 0.68;
    return `${100 + Math.cos(angle) * radius},${100 + Math.sin(angle) * radius}`;
  };
  if (available.length < 3) return <p className="text-sm text-zinc-400">Not enough comparable dimensions for a radar chart.</p>;
  return <section className="model-radar rounded-xl border border-zinc-800 bg-zinc-900/50 p-4" aria-labelledby="radar-title">
    <h2 id="radar-title" className="font-semibold text-zinc-50">Benchmark profile</h2><p className="text-xs text-zinc-400">LiveBench dimensions · higher is better</p>
    <div className="radar-layout"><svg viewBox="0 0 200 200" role="img" aria-labelledby="radar-title radar-description"><desc id="radar-description">{available.length === DIMENSIONS.length ? 'Radar chart of all five LiveBench dimension scores.' : 'Radar chart unavailable because one or more LiveBench dimensions are missing.'}</desc>{[25,50,75,100].map((level) => <polygon key={level} points={DIMENSIONS.map((_, i) => point(i, level)).join(' ')} fill="none" stroke="#b8d1d3" strokeWidth="1" />)}{DIMENSIONS.map((_, i) => <line key={i} x1="100" y1="100" x2={point(i, 100).split(',')[0]} y2={point(i, 100).split(',')[1]} stroke="#b8d1d3" />)}{available.length === DIMENSIONS.length && <polygon points={available.map((entry) => point(entry.index, entry.value)).join(' ')} fill="#13847c44" stroke="#087b75" strokeWidth="3" />}</svg><div>{available.length !== DIMENSIONS.length && <p className="mb-2 text-xs">Radar unavailable with partial dimensions.</p>}<dl>{available.map((entry) => <div key={entry.label}><dt>{entry.label}</dt><dd>{entry.value.toFixed(1)}</dd></div>)}</dl></div></div>
  </section>;
}
