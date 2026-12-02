import { z } from 'zod';
import { getSupabaseAnonClient } from '@/lib/supabase/client';
import { classifyEvalRunStatus } from '@/lib/evals/status';
import { buildEvalSuite } from '@/lib/evals/suite';
import { FB_EVAL_SUITE_VERSION } from '@/lib/evals/types';
import type { EvalRunRecord } from '@/lib/supabase/types';
import releaseManifest from '@/config/benchmark-release.json';

export const BENCHMARK_DATA_PATH = '/api/v1/research/benchmarks';

const releaseSchema = z.object({
  suiteVersion: z.literal(FB_EVAL_SUITE_VERSION),
  seed: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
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
    if (run.suite_version !== FB_EVAL_SUITE_VERSION || !/^\d{4}-(0[1-9]|1[0-2])$/.test(run.seed_tag)) continue;
    if (!Number.isFinite(Date.parse(run.evaluated_at))) continue;
    const seedRuns = bySeed.get(run.seed_tag) ?? [];
    seedRuns.push(run);
    bySeed.set(run.seed_tag, seedRuns);
  }

  for (const [seed, seedRuns] of [...bySeed].sort(([left], [right]) => right.localeCompare(left))) {
    const expectedPrompts = new Map(buildEvalSuite(seed).map((prompt) => [prompt.id, prompt.pillar]));
    const eligibleEndpoints = new Map<string, EvalRunRecord>();

    for (const run of seedRuns.sort((left, right) =>
      Date.parse(right.evaluated_at) - Date.parse(left.evaluated_at) || right.id - left.id
    )) {
      const parsed = promptResultSchema.safeParse(run.prompt_results);
      if (!parsed.success || run.total_count !== expectedPrompts.size) continue;
      const promptResults = parsed.data;
      if (classifyEvalRunStatus({ total_count: run.total_count, prompt_results: promptResults }).status !== 'completed') continue;
      if (promptResults.length !== expectedPrompts.size) continue;
      if (promptResults.filter((prompt) => prompt.passed).length !== run.passed_count) continue;
      const scores = [run.overall_score, run.coding_score, run.tools_score, run.if_score, run.reasoning_score];
      if (scores.some((score) => !Number.isFinite(score) || score < 0 || score > 100)) continue;
      const observedPromptIds = new Set(promptResults.map((prompt) => prompt.promptId));
      if (observedPromptIds.size !== expectedPrompts.size) continue;
      if (promptResults.some((prompt) =>
        expectedPrompts.get(prompt.promptId) !== prompt.pillar ||
        (prompt.error && prompt.detail !== 'Model invoked native tool call instead of JSON')
      )) continue;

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

export function selectReviewedBenchmarkCohort(runs: readonly EvalRunRecord[], manifest: unknown) {
  const approval = releaseSchema.safeParse(manifest);
  if (!approval.success) return null;
  const { runIds, ...evidence } = approval.data;
  const approvedIds = new Set(runIds);
  const approvedRuns = runs.filter((run) => approvedIds.has(run.id) && run.seed_tag === evidence.seed);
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
