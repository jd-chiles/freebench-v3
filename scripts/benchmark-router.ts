import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { selectDynamicRoute } from '@/lib/api/router';
import type { LeaderboardModel, ProviderSlug } from '@/lib/supabase/types';

interface BenchmarkWorkload {
  name: string;
  task: string;
  messages: Array<{ role: 'user'; content: string }>;
  providers?: ProviderSlug[];
}

interface BenchmarkSummary {
  workload: string;
  expectedTask: string;
  iterations: number;
  routed: number;
  p50PlanningMs: number;
  p95PlanningMs: number;
  meanRecommendedQuality: number;
  meanShortlistQualityRegret: number;
  meanFallbackCandidates: number;
  providersSelected: string[];
}

const DEFAULT_ITERATIONS = 250;
const WORKLOADS: BenchmarkWorkload[] = [
  {
    name: 'general-chat',
    task: 'general-chat',
    messages: [{ role: 'user', content: 'hey!' }],
  },
  {
    name: 'math',
    task: 'math',
    messages: [{ role: 'user', content: 'Prove using induction that n squared sums to n(n+1)(2n+1)/6.' }],
  },
  {
    name: 'agentic-coding',
    task: 'agentic-coding',
    messages: [{ role: 'user', content: 'Fix the bug in this TypeScript function and explain the patch.' }],
  },
  {
    name: 'provider-filter',
    task: 'general-chat',
    messages: [{ role: 'user', content: 'hey!' }],
    providers: ['groq'],
  },
];

function parseIterations(args: string[]): number {
  if (args.length === 0) return DEFAULT_ITERATIONS;
  if (args.length !== 1 || !args[0]!.startsWith('--iterations=')) {
    throw new Error('Usage: npm run benchmark:router -- [--iterations=<1-10000>]');
  }
  const iterationArg = args[0]!;
  const parsed = Number(iterationArg.slice('--iterations='.length));
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 10_000) {
    throw new Error('Iterations must be a whole number between 1 and 10000.');
  }
  return parsed;
}

function percentile(values: number[], quantile: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  return Number(sorted[Math.max(0, Math.ceil(sorted.length * quantile) - 1)]!.toFixed(3));
}

function mean(values: number[]): number {
  return Number((values.reduce((total, value) => total + value, 0) / values.length).toFixed(2));
}

function runWorkload(models: LeaderboardModel[], workload: BenchmarkWorkload, iterations: number): BenchmarkSummary {
  for (let warmup = 0; warmup < Math.min(20, iterations); warmup += 1) {
    selectDynamicRoute(models, workload);
  }

  const planningTimes: number[] = [];
  const qualityScores: number[] = [];
  const qualityRegrets: number[] = [];
  const fallbackCounts: number[] = [];
  const providersSelected = new Set<string>();
  let routed = 0;

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const startedAt = performance.now();
    const result = selectDynamicRoute(models, workload);
    planningTimes.push(performance.now() - startedAt);
    assert.equal(result.task, workload.task, `${workload.name} must retain its expected task`);
    assert.ok(result.recommended, `${workload.name} must select an eligible route`);
    routed += 1;
    providersSelected.add(result.recommended.provider_slug);
    fallbackCounts.push(result.fallbacks.length);

    const selectedQuality = result.recommended.score_breakdown?.quality;
    assert.equal(typeof selectedQuality, 'number', `${workload.name} must expose catalog quality`);
    const shortlistQualities = [selectedQuality!, ...result.fallbacks.map((candidate) => {
      assert.equal(typeof candidate.score_breakdown?.quality, 'number');
      return candidate.score_breakdown!.quality;
    })];
    qualityScores.push(selectedQuality!);
    qualityRegrets.push(Math.max(...shortlistQualities) - selectedQuality!);

    if (workload.providers) {
      assert.ok(workload.providers.includes(result.recommended.provider_slug));
      assert.ok(result.fallbacks.every((candidate) => workload.providers!.includes(candidate.provider_slug)));
    }
  }

  return {
    workload: workload.name,
    expectedTask: workload.task,
    iterations,
    routed,
    p50PlanningMs: percentile(planningTimes, 0.5),
    p95PlanningMs: percentile(planningTimes, 0.95),
    meanRecommendedQuality: mean(qualityScores),
    meanShortlistQualityRegret: mean(qualityRegrets),
    meanFallbackCandidates: mean(fallbackCounts),
    providersSelected: [...providersSelected].sort(),
  };
}

const iterations = parseIterations(process.argv.slice(2));
const seedBytes = readFileSync('data/seed-snapshot.json');
const seedSnapshot = JSON.parse(seedBytes.toString('utf8')) as { models?: LeaderboardModel[] };
assert.ok(Array.isArray(seedSnapshot.models) && seedSnapshot.models.length > 0, 'seed snapshot must contain models');

const report = {
  schemaVersion: 1,
  measurement: 'offline-router-selection',
  generatedAt: new Date().toISOString(),
  catalog: {
    source: 'data/seed-snapshot.json',
    models: seedSnapshot.models.length,
    sha256: createHash('sha256').update(seedBytes).digest('hex'),
  },
  iterationsPerWorkload: iterations,
  workloads: WORKLOADS.map((workload) => runWorkload(seedSnapshot.models!, workload, iterations)),
  interpretation: {
    planningLatency: 'Measures local route planning only; excludes network and model inference.',
    recommendedQuality: 'Catalog task-quality score; not a judgment of generated response quality.',
    qualityRegret: 'Difference from the highest catalog-quality score in the returned shortlist.',
    fallbackCandidates: 'Planned fallback endpoints; runtime attempts are covered by proxy tests.',
  },
};

console.log(JSON.stringify(report, null, 2));
