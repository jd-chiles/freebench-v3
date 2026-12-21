import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';

export interface BfclEvidenceViewRow {
  raw_model_id: string;
  canonical_id: string | null;
  model_match_status: BenchmarkEvidence['model_match_status'];
  scores: Record<string, number>;
}

export function buildBfclEvidenceViewRows(evidence: readonly BenchmarkEvidence[]): BfclEvidenceViewRow[] {
  const rows = new Map<string, BfclEvidenceViewRow>();
  for (const item of evidence) {
    if (item.source_slug !== 'bfcl-v4') continue;
    const row = rows.get(item.raw_model_id) ?? {
      raw_model_id: item.raw_model_id,
      canonical_id: item.canonical_id,
      model_match_status: item.model_match_status,
      scores: {},
    };
    if (row.canonical_id !== item.canonical_id || row.model_match_status !== item.model_match_status) {
      throw new Error(`Conflicting model match identity for ${item.raw_model_id}`);
    }
    if (row.scores[item.category] !== undefined && row.scores[item.category] !== item.score) {
      throw new Error(`Conflicting BFCL V4 category value for ${item.raw_model_id}/${item.category}`);
    }
    row.scores[item.category] = item.score;
    rows.set(item.raw_model_id, row);
  }
  return [...rows.values()].sort((a, b) => a.raw_model_id.localeCompare(b.raw_model_id));
}
