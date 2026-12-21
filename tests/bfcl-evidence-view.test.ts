import { describe, expect, it } from 'vitest';
import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';
import { buildBfclEvidenceViewRows } from '@/lib/research/bfcl-evidence-view';

function evidence(overrides: Partial<BenchmarkEvidence> = {}): BenchmarkEvidence {
  return {
    source_slug: 'bfcl-v4', evaluator: 'BFCL', provenance_class: 'third_party_aggregate', benchmark_family: 'bfcl-v4', benchmark_version: '20260412',
    category: 'live_accuracy', metric_key: 'bfcl_v4_live_accuracy', raw_model_id: 'model (FC)', canonical_id: null, model_match_status: 'unmatched',
    model_match_confidence: null, score: 42, score_unit: 'percent', source_url: 'https://gorilla.cs.berkeley.edu/data_overall.csv',
    published_at: '2026-04-12T00:00:00.000Z', retrieved_at: '2026-12-20T20:00:00.000Z', protocol_metadata: {}, ...overrides,
  };
}

describe('buildBfclEvidenceViewRows', () => {
  it('retains raw model labels and category values, ignoring other sources', () => {
    const rows = buildBfclEvidenceViewRows([evidence(), evidence({ category: 'memory_accuracy', score: 70 }), evidence({ source_slug: 'livebench2', raw_model_id: 'ignored' })]);
    expect(rows).toEqual([{ raw_model_id: 'model (FC)', canonical_id: null, model_match_status: 'unmatched', scores: { live_accuracy: 42, memory_accuracy: 70 } }]);
  });

  it('rejects conflicting duplicate category values', () => {
    expect(() => buildBfclEvidenceViewRows([evidence(), evidence({ score: 43 })])).toThrow('Conflicting BFCL V4 category value');
  });
});
