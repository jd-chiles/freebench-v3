import {
  EVAL_PILLAR_WEIGHTS,
  type CompletedEvalScores,
  type EvalPillar,
  type EvalPrompt,
  type IncompleteEvalScores,
  type PromptRunResult,
} from './types';

type GradeEvidence = Pick<PromptRunResult, 'attempted' | 'detail' | 'error' | 'score'>;

export function isGradedEvalResult(result: GradeEvidence): boolean {
  if (result.attempted === false || !Number.isFinite(result.score) || result.score < 0 || result.score > 1) {
    return false;
  }
  if (result.detail === 'Provider request failed') return false;
  return !result.error || /\bHTTP\s+400\b.*tool_use_failed/i.test(result.error);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function aggregateEvalScores(
  suite: ReadonlyArray<Pick<EvalPrompt, 'id' | 'pillar'>>,
  results: readonly PromptRunResult[]
): CompletedEvalScores | IncompleteEvalScores {
  const byPrompt = new Map<string, PromptRunResult | null>();
  for (const result of results) {
    byPrompt.set(result.promptId, byPrompt.has(result.promptId) ? null : result);
  }

  function pillarScore(pillar: EvalPillar): number | null {
    let sum = 0;
    let count = 0;
    for (const prompt of suite) {
      if (prompt.pillar !== pillar) continue;
      const result = byPrompt.get(prompt.id);
      if (!result || result.pillar !== pillar || !isGradedEvalResult(result)) return null;
      sum += result.score;
      count += 1;
    }
    return count > 0 ? round2((sum / count) * 100) : null;
  }

  const coding = pillarScore('coding');
  const tools = pillarScore('tools');
  const instructionFollowing = pillarScore('if');
  const reasoning = pillarScore('reasoning');
  if (coding === null || tools === null || instructionFollowing === null || reasoning === null) {
    return { overallScore: null, pillarScores: { coding, tools, if: instructionFollowing, reasoning } };
  }
  return {
    overallScore: round2(
      coding * EVAL_PILLAR_WEIGHTS.coding +
      tools * EVAL_PILLAR_WEIGHTS.tools +
      instructionFollowing * EVAL_PILLAR_WEIGHTS.if +
      reasoning * EVAL_PILLAR_WEIGHTS.reasoning
    ),
    pillarScores: { coding, tools, if: instructionFollowing, reasoning },
  };
}
