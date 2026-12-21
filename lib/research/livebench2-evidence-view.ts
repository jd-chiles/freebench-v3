import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';

export const LIVEBENCH2_VIEW_CATEGORIES = [
  'long_agentic',
  'reasoning',
  'coding',
  'browser',
  'data_analysis',
  'research',
  'design',
] as const;

export type LiveBench2ViewCategory = (typeof LIVEBENCH2_VIEW_CATEGORIES)[number];

export interface LiveBench2EvidenceViewRow {
  raw_model_id: string;
  canonical_id: string | null;
  model_match_status: BenchmarkEvidence['model_match_status'];
  scores: Partial<Record<LiveBench2ViewCategory, number>>;
}

export function buildLiveBench2EvidenceViewRows(
  evidence: readonly BenchmarkEvidence[]
): LiveBench2EvidenceViewRow[] {
  const byRawModel = new Map<string, LiveBench2EvidenceViewRow>();

  for (const item of evidence) {
    if (!LIVEBENCH2_VIEW_CATEGORIES.includes(item.category as LiveBench2ViewCategory)) continue;
    const category = item.category as LiveBench2ViewCategory;
    const row = byRawModel.get(item.raw_model_id) ?? {
      raw_model_id: item.raw_model_id,
      canonical_id: item.canonical_id,
      model_match_status: item.model_match_status,
      scores: {},
    };

    if (
      row.canonical_id !== item.canonical_id ||
      row.model_match_status !== item.model_match_status
    ) {
      throw new Error(`Conflicting model match identity for ${item.raw_model_id}`);
    }
    if (row.scores[category] !== undefined && row.scores[category] !== item.score) {
      throw new Error(`Conflicting LiveBench 2.0 category value for ${item.raw_model_id}/${category}`);
    }

    row.scores[category] = item.score;
    byRawModel.set(item.raw_model_id, row);
  }

  return [...byRawModel.values()].sort((a, b) => a.raw_model_id.localeCompare(b.raw_model_id));
}
