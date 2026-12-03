import { describe, expect, it } from 'vitest';
import { buildEvalSuite } from '@/lib/evals/suite';
import { FB_EVAL_SUITE_VERSION } from '@/lib/evals/types';
import type { EvalRunRecord } from '@/lib/supabase/types';
import { selectBenchmarkCohort, selectEvalCalibrationSample, selectReviewedBenchmarkCohort } from '@/lib/research/benchmark-cohort';
import { getPreviousUtcMonth, summarizeMonthlyObservations, summarizeProbeSamples } from '@/lib/research/summary';
import { GET as downloadMonthlyReport } from '@/app/api/v1/research/monthly/[edition]/route';
import { generateMetadata as archiveMetadata } from '@/app/research/monthly-inference-report/[edition]/page';
import { getSiteUrl } from '@/lib/site';

const seed = '2026-11';
const suite = buildEvalSuite(seed);

function run(model: string, id: number): EvalRunRecord {
  return {
    id,
    canonical_id: model,
    provider_slug: 'groq',
    provider_model_id: model,
    suite_version: FB_EVAL_SUITE_VERSION,
    seed_tag: seed,
    overall_score: 100,
    coding_score: 100,
    tools_score: 100,
    if_score: 100,
    reasoning_score: 100,
    passed_count: suite.length,
    total_count: suite.length,
    avg_latency_ms: 7,
    prompt_results: suite.map((prompt) => ({
      promptId: prompt.id,
      pillar: prompt.pillar,
      passed: true,
      score: 1,
      latencyMs: 7,
      detail: 'local grading detail',
    })),
    evaluated_at: `2026-11-20T11:00:0${id}Z`,
  };
}

describe('research evidence', () => {
  it('serves a canonical November edition and a download with the verified aggregates', async () => {
    const params = Promise.resolve({ edition: '2026-11' });
    const response = await downloadMonthlyReport(new Request('https://example.com'), { params });
    const metadata = await archiveMetadata({ params });
    const edition = await response.json();
    const sums = edition.providers.reduce(
      (totals: { model_added: number; model_dropped: number; quota_changed: number },
       row: { model_added: number; model_dropped: number; quota_changed: number }) => ({
        model_added: totals.model_added + row.model_added,
        model_dropped: totals.model_dropped + row.model_dropped,
        quota_changed: totals.quota_changed + row.quota_changed,
      }), { model_added: 0, model_dropped: 0, quota_changed: 0 },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="freebench-inference-2026-11.json"');
    expect(metadata.alternates?.canonical).toBe(`${getSiteUrl()}/research/monthly-inference-report/2026-11`);
    expect(edition).toMatchObject({ coveredDays: 7, days: 30, eventTotals: { model_added: 133, model_dropped: 29, quota_changed: 10 } });
    expect(sums).toEqual(edition.eventTotals);
  });

  it('returns 404 for an unpublished monthly download', async () => {
    const params = Promise.resolve({ edition: '2099-01' });
    const response = await downloadMonthlyReport(new Request('https://example.com'), { params });
    expect(response.status).toBe(404);
  });
  it('uses the last full UTC calendar month across the year boundary', () => {
    const period = getPreviousUtcMonth(new Date('2026-12-31T20:00:00-08:00'));

    expect(period).toEqual({
      start: '2026-12-01T00:00:00.000Z',
      end: '2027-01-01T00:00:00.000Z',
      days: 31,
    });
  });

  it('reports probe successes and rate limits against the actual sample count', () => {
    const rows = [
      { provider_slug: 'groq', provider_model_id: 'first', ok: true, http_status: 200, probed_at: '2026-11-29T01:00:00Z' },
      { provider_slug: 'groq', provider_model_id: 'first', ok: false, http_status: 429, probed_at: '2026-11-29T02:00:00Z' },
      { provider_slug: 'groq', provider_model_id: 'second', ok: false, http_status: null, probed_at: '2026-11-29T03:00:00Z' },
    ];

    const summary = summarizeProbeSamples(rows);

    expect(summary).toEqual([{
      provider: 'groq', endpoints: 2, samples: 3, successes: 1, rateLimits: 1,
      lastObservedAt: '2026-11-29T03:00:00Z',
    }]);
  });

  it('exports only comparable recent endpoint runs and removes grading diagnostics', () => {
    const eligible = [run('a/model', 1), run('a/model', 2), run('b/model', 3)];
    const cohort = selectBenchmarkCohort(eligible);

    expect(cohort?.runs.map(({ canonicalId, evaluatedAt }) => [canonicalId, evaluatedAt])).toEqual([
      ['a/model', '2026-11-20T11:00:02Z'],
      ['b/model', '2026-11-20T11:00:03Z'],
    ]);
    expect(cohort?.runs[0]?.prompts[0]).toEqual({
      promptId: suite[0]?.id,
      pillar: suite[0]?.pillar,
      score: 1,
      passed: true,
      latencyMs: 7,
    });
  });

  it('withholds a cohort when only one model completed a particular release and seed', () => {
    const failed = run('b/model', 2);
    failed.prompt_results = failed.prompt_results.map((prompt, index) => index === 0
      ? { ...prompt, detail: 'Provider request failed', error: 'HTTP 429' }
      : prompt);
    const duplicate = run('c/model', 3);
    duplicate.prompt_results = duplicate.prompt_results.map((prompt, index, prompts) => (
      index === 0 ? (prompts[1] ?? prompt) : prompt
    ));
    const incompatible = { ...run('d/model', 4), seed_tag: '2026-10' };

    const cohort = selectBenchmarkCohort([run('a/model', 1), failed, duplicate, incompatible]);

    expect(cohort).toBeNull();
  });

  it('withholds materialized scores inconsistent with the graded prompts', () => {
    const stale = { ...run('b/model', 2), overall_score: 75, tools_score: 0 };

    expect(selectBenchmarkCohort([run('a/model', 1), stale])).toBeNull();
  });

  it('uses one completed current-version seed for exploratory anchor correlation', () => {
    const current = [
      run('a/model', 1),
      { ...run('a/model', 2), overall_score: 90 },
      { ...run('b/model', 3), overall_score: 70 },
    ];
    const latestAborted = { ...run('a/model', 4), seed_tag: '2026-12', prompt_results: [] };
    const oldSeed = { ...run('c/model', 5), seed_tag: '2026-10' };
    const oldVersion = { ...run('d/model', 6), suite_version: 'v1' };
    const models = [
      { canonical_id: 'a/model', freebench_score: 80 },
      { canonical_id: 'b/model', freebench_score: 75 },
      { canonical_id: 'c/model', freebench_score: 72 },
      { canonical_id: 'd/model', freebench_score: 65 },
    ];

    expect(selectEvalCalibrationSample([...current, latestAborted, oldSeed, oldVersion], models))
      .toEqual({ seed, pairs: [{ x: 75, y: 70 }, { x: 80, y: 90 }] });
  });

  it('publishes only the exact qualified rows approved in a release record', () => {
    const approval = {
      suiteVersion: FB_EVAL_SUITE_VERSION,
      seed,
      sourceRevision: 'a'.repeat(40),
      runIds: [1, 2],
      qualificationRecord: 'https://example.com/qualification',
      calibrationRecord: 'https://example.com/calibration',
      reviewRecord: 'https://example.com/review',
    };
    const rows = [run('a/model', 1), run('b/model', 2), run('c/model', 3)]
      .map((row) => ({ ...row, source_revision: approval.sourceRevision }));

    expect(selectReviewedBenchmarkCohort(rows, null)).toBeNull();
    expect(selectReviewedBenchmarkCohort(rows, { ...approval, runIds: [1, 4] })).toBeNull();
    expect(selectReviewedBenchmarkCohort(rows, { ...approval, sourceRevision: 'b'.repeat(40) })).toBeNull();
    expect(selectReviewedBenchmarkCohort(rows, approval)?.runs.map((row) => row.canonicalId))
      .toEqual(['a/model', 'b/model']);
  });

  it('counts observed UTC days separately from changes and unsuccessful provider runs', () => {
    const report = summarizeMonthlyObservations([
      { status: 'success', completed_at: '2026-11-05T04:00:00Z', providers_succeeded: 4 },
      { status: 'partial', completed_at: '2026-11-04T23:30:00-05:00', providers_succeeded: 2 },
      { status: 'failed', completed_at: '2026-11-06T01:00:00Z', providers_succeeded: 0 },
    ], [
      { event_type: 'model_dropped', provider_slug: 'groq', detected_at: '2026-11-06T03:00:00Z' },
    ]);

    expect(report).toEqual({
      coveredDays: 1,
      syncTotals: { success: 1, partial: 1, failed: 1 },
      eventTotals: { model_added: 0, model_dropped: 1, quota_changed: 0 },
      providerTotals: [['groq', { model_added: 0, model_dropped: 1, quota_changed: 0 }]],
      latestObservation: '2026-11-06T03:00:00.000Z',
    });
  });
});
