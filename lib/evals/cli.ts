import { z } from 'zod';

export const EVAL_LIMIT_MAX = 8;
export const EVAL_SWEEP_LIMIT_MAX = 4;
export const SOCIAL_LIMIT_MAX = 5;

const integer = z.string().regex(/^(0|[1-9]\d*)$/).transform(Number).refine(Number.isSafeInteger);

export function parseBoundedInteger(value: string, minimum: number, maximum: number, label: string): number {
  const parsed = integer.safeParse(value);
  if (!parsed.success || parsed.data < minimum || parsed.data > maximum) {
    throw new Error(`${label} must be a whole number between ${minimum} and ${maximum}.`);
  }
  return parsed.data;
}

export function parseBoundedLimit(value: string, maximum: number, label: string): number {
  return parseBoundedInteger(value, 1, maximum, label);
}

export type EvalRunStatus = 'no_eligible' | 'aborted' | 'partial' | 'completed';

export function classifyEvalRunOutcome(input: {
  readonly candidateCount: number;
  readonly completedCount: number;
}): EvalRunStatus {
  if (input.candidateCount === 0) return 'no_eligible';
  if (input.completedCount === 0) return 'aborted';
  if (input.completedCount < input.candidateCount) return 'partial';
  return 'completed';
}

/** Allow a scheduled batch with no eligible candidates, but never hide total provider failure. */
export function shouldFailOnEmptyEval(status: EvalRunStatus, allowEmptyBatch: boolean): boolean {
  return status === 'aborted' || (status === 'no_eligible' && !allowEmptyBatch);
}

