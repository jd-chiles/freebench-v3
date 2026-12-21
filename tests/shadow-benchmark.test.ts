import { describe, expect, it } from 'vitest';
import { validateBenchmarkEvidence, type BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';
import { computeShadowCategoryScores } from '@/lib/scoring/shadow-benchmark';

function evidence(overrides: Partial<BenchmarkEvidence> = {}): BenchmarkEvidence {
  return validateBenchmarkEvidence({
    source_slug: 'livebench2',
    evaluator: 'LiveBench',
    provenance_class: 'benchmark_run',
    benchmark_family: 'livebench-2.0',
    benchmark_version: '20261216',
    category: 'coding',
    metric_key: 'livebench2_coding',
    raw_model_id: 'provider/model',
    canonical_id: 'model-a',
    model_match_status: 'matched',
    model_match_confidence: null,
    score: 70,
    score_unit: 'percent',
    source_url: 'https://livebench.ai/data/20261216/table.csv',
    published_at: '2026-12-16T00:00:00.000Z',
    retrieved_at: '2026-12-20T14:00:00.000Z',
    protocol_metadata: {},
    ...overrides,
  });
}

describe('computeShadowCategoryScores', () => {
  it('scores only matched models and returns category-level evidence without an overall score', () => {
    const rows = computeShadowCategoryScores([
      evidence({ score: 70 }),
      evidence({
        benchmark_family: 'independent-coding',
        benchmark_version: 'r1',
        score: 80,
        source_slug: 'independent',
        raw_model_id: 'model-a',
      }),
      evidence({
        raw_model_id: 'unmapped/model',
        canonical_id: null,
        model_match_status: 'unmatched',
        score: 99,
      }),
    ]);

    expect(rows).toEqual([
      {
        canonical_id: 'model-a',
        category: 'coding',
        score: 75,
        source_families: ['independent-coding', 'livebench-2.0'],
        releases: ['20261216', 'r1'],
        evidence_count: 2,
      },
    ]);
    expect(rows[0]).not.toHaveProperty('overall_score');
  });

  it('uses only the newest version per model/category/family', () => {
    const rows = computeShadowCategoryScores([
      evidence({ benchmark_version: '20261201', score: 60 }),
      evidence({ benchmark_version: '20261216', score: 75 }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.score).toBe(75);
    expect(rows[0]?.evidence_count).toBe(1);
    expect(rows[0]?.releases).toEqual(['20261216']);
  });

  it('rejects conflicting duplicates for one model/category/family/release', () => {
    expect(() => computeShadowCategoryScores([
      evidence({ score: 70 }),
      evidence({ score: 71 }),
    ])).toThrow('Conflicting shadow evidence');
  });
});
