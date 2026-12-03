'use client';

import { useState } from 'react';
import { CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import { isGradedEvalResult } from '@/lib/evals/aggregate';
import type { EvalPromptResultRecord } from '@/lib/supabase/types';

type PillarFilter = 'all' | 'coding' | 'tools' | 'if' | 'reasoning';

const PILLAR_TABS: ReadonlyArray<{ id: PillarFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'coding', label: 'Coding' },
  { id: 'tools', label: 'Tools' },
  { id: 'if', label: 'IFEval' },
  { id: 'reasoning', label: 'Reasoning' },
];

interface PromptBreakdownMatrixProps {
  results: EvalPromptResultRecord[];
}

/**
 * Renders filterable per-prompt pass/partial/fail details from an FB-Eval v2 run.
 */
export function PromptBreakdownMatrix({ results }: PromptBreakdownMatrixProps) {
  const [pillar, setPillar] = useState<PillarFilter>('all');
  const filtered =
    pillar === 'all' ? results : results.filter((item) => item.pillar === pillar);

  if (results.length === 0) {
    return (
      <p className="font-mono text-xs text-zinc-400">
        No per-prompt breakdown stored for this run.
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Pillar filter">
        {PILLAR_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={pillar === tab.id}
            onClick={() => setPillar(tab.id)}
            className={`rounded px-2 py-0.5 font-mono text-[11px] transition-colors ${
              pillar === tab.id
                ? 'bg-violet-500/25 font-semibold text-violet-200'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid gap-1.5 sm:grid-cols-2">
        {filtered.map((item) => {
          const graded = isGradedEvalResult(item);
          const isPass = graded && item.passed;
          const isPartial = graded && !isPass && item.score > 0;
          return (
            <div
              key={item.promptId}
              className="flex items-start justify-between gap-2 rounded-lg border border-zinc-800/90 bg-zinc-950/80 px-3 py-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  {!graded ? (
                    <MinusCircle className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  ) : isPass ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : isPartial ? (
                    <MinusCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                  )}
                  <code className="truncate font-mono text-[11px] font-semibold text-zinc-100">
                    {item.promptId}
                  </code>
                  <span className="rounded bg-zinc-900 px-1 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                    {item.pillar}
                  </span>
                </div>
                <p className="truncate text-[11px] text-zinc-400" title={item.detail}>
                  {item.detail}
                </p>
              </div>
              <div className="shrink-0 text-right font-mono text-[11px]">
                <div
                  className={
                    !graded
                      ? 'text-zinc-400'
                      : isPass
                      ? 'font-semibold text-emerald-300'
                      : isPartial
                        ? 'font-semibold text-amber-300'
                        : 'text-rose-300'
                  }
                >
                  {graded ? item.score.toFixed(2) : item.attempted === false ? 'Skipped' : 'Ungraded'}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {item.latencyMs > 0 ? `${item.latencyMs}ms` : '—'}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
