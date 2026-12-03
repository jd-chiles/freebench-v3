import type { EvalRunRecord } from '@/lib/supabase/types';
import { isGradedEvalResult } from './aggregate';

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
    ? run.prompt_results.filter((result) => result && typeof result.promptId === 'string' && result.promptId.length > 0)
    : [];
  const totalCount = run.total_count ?? results.length;
  const attemptedCount = new Set(results.filter((result) => result.attempted !== false).map((result) => result.promptId)).size;
  const nonModelErrors = results
    .filter((result) => !isGradedEvalResult(result))
    .map((r) => r.error ?? r.detail);

  if (totalCount <= 0 || attemptedCount !== totalCount || results.length !== totalCount || nonModelErrors.length > 0) {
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
