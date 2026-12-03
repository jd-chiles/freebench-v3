import type { EvalRunRecord } from '@/lib/supabase/types';
import { EVAL_DEADLINE_MESSAGE, type PromptRunResult } from './types';

export type EvalRunStatus = 'completed' | 'timed_out' | 'rate_limited' | 'aborted';

export interface EvalRunStatusInfo {
  status: EvalRunStatus;
  label: string;
  abortReason: string | null;
  attemptedCount: number;
  totalCount: number;
}

/**
 * Classifies an `eval_runs` row as completed, timed_out, rate_limited, or aborted
 * by inspecting `prompt_results` and `total_count` without requiring extra DB columns.
 */
export function classifyEvalRunStatus(
  run: Pick<EvalRunRecord, 'total_count' | 'prompt_results'>
): EvalRunStatusInfo {
  const results = Array.isArray(run.prompt_results)
    ? (run.prompt_results as PromptRunResult[])
    : [];
  const totalCount = run.total_count ?? results.length;
  const attemptedCount = results.length;
  const nonModelErrors = results
    .filter(
      (r) =>
        (typeof r.error === 'string' && r.error.length > 0 && !/tool_use_failed/i.test(r.error)) ||
        r.detail === 'Provider request failed'
    )
    .map((r) => r.error ?? r.detail);
  const hasProviderFailure = nonModelErrors.length > 0;
  const deadlineExceeded = results.at(-1)?.error === EVAL_DEADLINE_MESSAGE;

  if (attemptedCount < totalCount || hasProviderFailure || deadlineExceeded) {
    const lastError = nonModelErrors[nonModelErrors.length - 1] ?? null;
    if (nonModelErrors.some((e) => /abort|timeout|timed out|time budget exceeded/i.test(e))) {
      return {
        status: 'timed_out',
        label: 'Timed Out (Free Tier)',
        abortReason: lastError ?? 'Provider request timed out',
        attemptedCount,
        totalCount,
      };
    }
    if (nonModelErrors.some((e) => /\b429\b|rate.?limit|quota/i.test(e))) {
      return {
        status: 'rate_limited',
        label: 'Rate Limited',
        abortReason: lastError ?? 'Provider rate limit hit',
        attemptedCount,
        totalCount,
      };
    }
    return {
      status: 'aborted',
      label: 'Eval Aborted',
      abortReason: lastError ?? 'Provider request failed',
      attemptedCount,
      totalCount,
    };
  }

  return {
    status: 'completed',
    label: 'Completed',
    abortReason: null,
    attemptedCount,
    totalCount,
  };
}
