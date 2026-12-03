import { z } from 'zod';
import { getSupabaseAnonClient } from '@/lib/supabase/client';
import { aggregateEvalScores } from '@/lib/evals/aggregate';
import { classifyEvalRunStatus } from '@/lib/evals/status';
import { buildEvalSuite } from '@/lib/evals/suite';
import { FB_EVAL_SUITE_VERSION } from '@/lib/evals/types';
import type { EvalRunRecord, LeaderboardModel } from '@/lib/supabase/types';
import releaseManifest from '@/config/benchmark-release.json';

export const BENCHMARK_DATA_PATH = '/api/v1/research/benchmarks';
const MONTHLY_SEED = /^\d{4}-(0[1-9]|1[0-2])$/;

const releaseSchema = z.object({
  suiteVersion: z.literal(FB_EVAL_SUITE_VERSION),
  seed: z.string().regex(MONTHLY_SEED),
  sourceRevision: z.string().regex(/^[a-f0-9]{40}$/),
  runIds: z.array(z.number().int().positive()).min(2).max(100),
  qualificationRecord: z.string().url().startsWith('https://'),
  calibrationRecord: z.string().url().startsWith('https://'),
  reviewRecord: z.string().url().startsWith('https://'),
});

const promptResultSchema = z.array(z.object({
  promptId: z.string().min(1),
  pillar: z.enum(['coding', 'tools', 'if', 'reasoning']),
  passed: z.boolean(),
  score: z.number().min(0).max(1),
  latencyMs: z.number().finite().nonnegative(),
  detail: z.string(),
  error: z.string().optional(),
  attempted: z.literal(false).optional(),
}));

function publicRun(run: EvalRunRecord) {
  return {
    canonicalId: run.canonical_id,
    provider: run.provider_slug,
    providerModelId: run.provider_model_id,
    evaluatedAt: run.evaluated_at,
    scores: {
      overall: run.overall_score,
      coding: run.coding_score,
      toolCalling: run.tools_score,
      instructionFollowing: run.if_score,
      reasoning: run.reasoning_score,
    },
    passedCount: run.passed_count,
    totalCount: run.total_count,
    meanLatencyMs: run.avg_latency_ms,
    prompts: run.prompt_results.map(({ promptId, pillar, passed, score, latencyMs }) => ({
      promptId, pillar, passed, score, latencyMs,
    })),
  };
}

export function selectBenchmarkCohort(runs: readonly EvalRunRecord[]) {
  const bySeed = new Map<string, EvalRunRecord[]>();
  for (const run of runs) {
    if (run.suite_version !== FB_EVAL_SUITE_VERSION || !MONTHLY_SEED.test(run.seed_tag)) continue;
    if (!Number.isFinite(Date.parse(run.evaluated_at))) continue;
    const seedRuns = bySeed.get(run.seed_tag) ?? [];
    seedRuns.push(run);
    bySeed.set(run.seed_tag, seedRuns);
  }

  for (const [seed, seedRuns] of [...bySeed].sort(([left], [right]) => right.localeCompare(left))) {
    const suite = buildEvalSuite(seed);
    const expectedPrompts = new Map(suite.map((prompt) => [prompt.id, prompt.pillar]));
    const eligibleEndpoints = new Map<string, EvalRunRecord>();

    for (const run of seedRuns.sort((left, right) =>
      Date.parse(right.evaluated_at) - Date.parse(left.evaluated_at) || right.id - left.id
    )) {
      const parsed = promptResultSchema.safeParse(run.prompt_results);
      if (!parsed.success || run.total_count !== expectedPrompts.size) continue;
      const promptResults = parsed.data;
      if (classifyEvalRunStatus({ ...run, prompt_results: promptResults }).status !== 'completed') continue;
      if (promptResults.length !== expectedPrompts.size) continue;
      if (promptResults.filter((prompt) => prompt.passed).length !== run.passed_count) continue;
      const observedPromptIds = new Set(promptResults.map((prompt) => prompt.promptId));
      if (observedPromptIds.size !== expectedPrompts.size) continue;
      if (promptResults.some((prompt) =>
        expectedPrompts.get(prompt.promptId) !== prompt.pillar ||
        (prompt.error && prompt.detail !== 'Model invoked native tool call instead of JSON')
      )) continue;
      const { overallScore, pillarScores } = aggregateEvalScores(suite, promptResults);
      if (overallScore === null || overallScore !== run.overall_score ||
          pillarScores.coding !== run.coding_score || pillarScores.tools !== run.tools_score ||
          pillarScores.if !== run.if_score || pillarScores.reasoning !== run.reasoning_score) continue;

      const endpointKey = JSON.stringify([run.provider_slug, run.provider_model_id]);
      if (!eligibleEndpoints.has(endpointKey)) eligibleEndpoints.set(endpointKey, run);
    }

    const qualifiedRuns = [...eligibleEndpoints.values()];
    if (new Set(qualifiedRuns.map((run) => run.canonical_id)).size < 2) continue;
    return {
      schemaVersion: 1,
      source: 'FreeBench FB-Eval stored endpoint runs',
      suiteVersion: FB_EVAL_SUITE_VERSION,
      seed,
      runs: qualifiedRuns.sort((left, right) =>
        left.canonical_id.localeCompare(right.canonical_id) || left.provider_slug.localeCompare(right.provider_slug)
      ).map(publicRun),
    };
  }

  return null;
}

export function selectEvalCalibrationSample(
  runs: readonly EvalRunRecord[],
  models: ReadonlyArray<Pick<LeaderboardModel, 'canonical_id' | 'freebench_score'>>
) {
  const completed = runs
    .filter((run) =>
      run.suite_version === FB_EVAL_SUITE_VERSION && MONTHLY_SEED.test(run.seed_tag) &&
      Number.isFinite(Date.parse(run.evaluated_at)) && run.overall_score !== null &&
      Number.isFinite(run.overall_score) && classifyEvalRunStatus(run).status === 'completed'
    )
    .sort((left, right) =>
      right.seed_tag.localeCompare(left.seed_tag) ||
      Date.parse(right.evaluated_at) - Date.parse(left.evaluated_at) || right.id - left.id
    );
  const seed = completed[0]?.seed_tag ?? null;
  const compositeByModel = new Map(models.map((model) => [model.canonical_id, model.freebench_score]));
  const seen = new Set<string>();
  const pairs: Array<{ x: number; y: number }> = [];
  for (const run of completed) {
    if (run.seed_tag !== seed || seen.has(run.canonical_id)) continue;
    seen.add(run.canonical_id);
    const compositeScore = compositeByModel.get(run.canonical_id);
    if (typeof compositeScore === 'number' && Number.isFinite(compositeScore) && run.overall_score !== null) {
      pairs.push({ x: compositeScore, y: run.overall_score });
    }
  }
  return { seed, pairs };
}

export function selectReviewedBenchmarkCohort(runs: readonly EvalRunRecord[], manifest: unknown) {
  const approval = releaseSchema.safeParse(manifest);
  if (!approval.success) return null;
  const { runIds, ...evidence } = approval.data;
  const approvedIds = new Set(runIds);
  const approvedRuns = runs.filter((run) =>
    approvedIds.has(run.id) && run.seed_tag === evidence.seed && run.source_revision === evidence.sourceRevision
  );
  if (approvedIds.size !== runIds.length || new Set(approvedRuns.map((run) => run.id)).size !== runIds.length) return null;
  const cohort = selectBenchmarkCohort(approvedRuns);
  if (!cohort || cohort.runs.length !== runIds.length) return null;
  return { ...cohort, evidence };
}

export async function getQualifiedBenchmarkCohort() {
  const approval = releaseSchema.safeParse(releaseManifest);
  if (!approval.success) return null;
  const db = getSupabaseAnonClient();
  if (!db) return null;
  const { data, error } = await db.from('eval_runs').select('*')
    .in('id', approval.data.runIds).returns<EvalRunRecord[]>();
  if (error || !data) return null;
  return selectReviewedBenchmarkCohort(data, releaseManifest);
}
