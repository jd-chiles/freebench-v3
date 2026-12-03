'use client';

import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PromptBreakdownMatrix } from '@/components/eval/PromptBreakdownMatrix';
import { classifyEvalRunStatus } from '@/lib/evals/status';
import { formatContextWindow, formatRelativeTime } from '@/lib/format';
import type { EvalRunRecord } from '@/lib/supabase/types';

interface ModelMeta {
  displayName: string;
  freebenchScore: number | null;
  contextWindow: number | null;
}

interface EvalExplorerClientProps {
  runs: EvalRunRecord[];
  modelMap: Record<string, ModelMeta>;
}

/**
 * Interactive FB-Eval v2 runs table with Latest-per-Model toggle and
 * expandable 20-prompt pass/fail breakdown per run.
 */
export function EvalExplorerClient({ runs, modelMap }: EvalExplorerClientProps) {
  const [showAllRuns, setShowAllRuns] = useState(false);

  const visibleRuns = useMemo(() => {
    const base = showAllRuns
      ? [...runs]
      : Array.from(
          runs
            .reduce((map, run) => {
              const existing = map.get(run.canonical_id);
              if (!existing) {
                map.set(run.canonical_id, run);
              } else {
                const existingCompleted =
                  classifyEvalRunStatus(existing).status === 'completed';
                const currentCompleted =
                  classifyEvalRunStatus(run).status === 'completed';
                // Prefer newest completed run over a newer aborted retry
                if (!existingCompleted && currentCompleted) {
                  map.set(run.canonical_id, run);
                }
              }
              return map;
            }, new Map<string, EvalRunRecord>())
            .values()
        );

    return base.sort((a, b) => {
      const aAborted = classifyEvalRunStatus(a).status !== 'completed' ? 1 : 0;
      const bAborted = classifyEvalRunStatus(b).status !== 'completed' ? 1 : 0;
      if (aAborted !== bAborted) return aAborted - bAborted;
      return Number(b.overall_score) - Number(a.overall_score);
    });
  }, [runs, showAllRuns]);

  const [expandedRunId, setExpandedRunId] = useState<number | null>(
    () => visibleRuns[0]?.id ?? null
  );

  if (runs.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-10 text-center">
        <p className="text-sm font-medium text-zinc-200">
          No FB-Eval v2 runs recorded yet.
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          Automated stealth evaluations run every 6 hours and persist full prompt-level results
          here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs text-zinc-400">
          Showing <strong className="text-zinc-100">{visibleRuns.length}</strong>{' '}
          {showAllRuns ? 'total eval runs' : 'evaluated models'} — click any row to inspect all 20
          prompts
        </span>
        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-1">
          <button
            type="button"
            onClick={() => setShowAllRuns(false)}
            className={`rounded px-2.5 py-1 font-mono text-[11px] transition-colors ${
              !showAllRuns
                ? 'bg-zinc-800 font-semibold text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Latest per model
          </button>
          <button
            type="button"
            onClick={() => setShowAllRuns(true)}
            className={`rounded px-2.5 py-1 font-mono text-[11px] transition-colors ${
              showAllRuns
                ? 'bg-zinc-800 font-semibold text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            All runs ({runs.length})
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
        <table className="w-full min-w-[820px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-950/70 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="w-8 px-3 py-3" />
              <th className="px-3 py-3">Model</th>
              <th className="px-3 py-3">FB-Eval</th>
              <th className="px-3 py-3">Code</th>
              <th className="px-3 py-3">Tools</th>
              <th className="px-3 py-3">IFEval</th>
              <th className="px-3 py-3">Logic</th>
              <th className="px-3 py-3">Passed</th>
              <th className="px-3 py-3">Provider &amp; Suite</th>
              <th className="px-3 py-3 text-right">Evaluated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {visibleRuns.map((run) => {
              const isExpanded = expandedRunId === run.id;
              const meta = modelMap[run.canonical_id];
              const statusInfo = classifyEvalRunStatus(run);
              const isCompleted = statusInfo.status === 'completed';
              return (
                <Fragment key={run.id}>
                  <tr
                    onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                    className="cursor-pointer transition-colors hover:bg-zinc-900/80"
                  >
                    <td className="px-3 py-3 text-zinc-400">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-violet-300" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5">
                        <Link
                          href={`/models/${encodeURIComponent(run.canonical_id)}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-semibold text-zinc-100 hover:text-emerald-400"
                        >
                          {meta?.displayName ?? run.canonical_id}
                        </Link>
                        <div className="font-mono text-[10px] text-zinc-400">
                          {run.canonical_id}
                          {meta?.contextWindow
                            ? ` · ${formatContextWindow(meta.contextWindow)}`
                            : ''}
                          {typeof meta?.freebenchScore === 'number'
                            ? ` · Anchor ${meta.freebenchScore.toFixed(1)}`
                            : ''}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {isCompleted ? (
                        <span className="inline-flex items-center rounded border border-violet-500/35 bg-violet-500/15 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-violet-200">
                          {Number(run.overall_score).toFixed(1)}
                        </span>
                      ) : (
                        <span
                          title={statusInfo.abortReason ?? statusInfo.label}
                          className="inline-flex items-center rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300"
                        >
                          {statusInfo.status === 'timed_out'
                            ? 'Timed Out'
                            : statusInfo.status === 'rate_limited'
                              ? 'Rate Limited'
                              : 'Aborted'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-zinc-200">
                      {isCompleted ? Number(run.coding_score).toFixed(0) : '—'}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-zinc-200">
                      {isCompleted ? Number(run.tools_score).toFixed(0) : '—'}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-zinc-200">
                      {isCompleted ? Number(run.if_score).toFixed(0) : '—'}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-zinc-200">
                      {isCompleted ? Number(run.reasoning_score).toFixed(0) : '—'}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-zinc-300">
                      {isCompleted
                        ? `${run.passed_count}/${run.total_count}`
                        : `${statusInfo.attemptedCount}/${run.total_count} att.`}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono text-[11px] text-zinc-300">
                        {run.provider_slug}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-500">
                        {run.suite_version}:{run.seed_tag}
                        {run.avg_latency_ms ? ` · ${run.avg_latency_ms}ms` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[11px] text-zinc-400">
                      {formatRelativeTime(run.evaluated_at)}
                    </td>
                  </tr>

                  {isExpanded ? (
                    <tr className="bg-zinc-950/60">
                      <td colSpan={10} className="px-4 py-4">
                        <PromptBreakdownMatrix
                          results={Array.isArray(run.prompt_results) ? run.prompt_results : []}
                        />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
