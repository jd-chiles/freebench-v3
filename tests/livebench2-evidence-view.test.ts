import { describe, expect, it } from 'vitest';
import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';
import { buildLiveBench2EvidenceViewRows } from '@/lib/research/livebench2-evidence-view';

function evidence(overrides: Partial<BenchmarkEvidence> = {}): BenchmarkEvidence {
  return {
    source_slug: 'livebench2',
    evaluator: 'LiveBench',
    provenance_class: 'benchmark_run',
    benchmark_family: 'livebench-2.0',
    benchmark_version: '20261216',
    category: 'coding',
    metric_key: 'livebench2_coding',
    raw_model_id: 'model/a',
    canonical_id: null,
    model_match_status: 'unmatched',
    model_match_confidence: null,
    score: 0,
    score_unit: 'percent',
    source_url: 'https://livebench.ai/data/20261216/table.csv',
    published_at: '2026-12-16T00:00:00.000Z',
    retrieved_at: '2026-12-20T13:42:15.000Z',
    protocol_metadata: {},
    ...overrides,
  };
}

describe('buildLiveBench2EvidenceViewRows', () => {
  it('groups exact raw model IDs, preserves zero, and leaves absent categories missing', () => {
    const rows = buildLiveBench2EvidenceViewRows([
      evidence({ score: 0 }),
      evidence({ category: 'reasoning', metric_key: 'livebench2_reasoning', score: 63.5 }),
    ]);

    expect(rows).toEqual([{
      raw_model_id: 'model/a',
      canonical_id: null,
      model_match_status: 'unmatched',
      scores: { coding: 0, reasoning: 63.5 },
    }]);
    expect(rows[0]?.scores.browser).toBeUndefined();
  });

  it('keeps matched canonical identity and sorts raw IDs deterministically', () => {
    const rows = buildLiveBench2EvidenceViewRows([
      evidence({ raw_model_id: 'z-model', score: 10 }),
      evidence({ raw_model_id: 'a-model', canonical_id: 'canonical-a', model_match_status: 'matched', score: 20 }),
    ]);

    expect(rows.map((row) => row.raw_model_id)).toEqual(['a-model', 'z-model']);
    expect(rows[0]).toMatchObject({ canonical_id: 'canonical-a', model_match_status: 'matched' });
  });

  it('rejects conflicting duplicate source values for one category', () => {
    expect(() => buildLiveBench2EvidenceViewRows([
      evidence({ score: 10 }),
      evidence({ score: 11 }),
    ])).toThrow('Conflicting LiveBench 2.0 category value');
  });
});
