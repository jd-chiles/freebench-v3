import { z } from 'zod';

export const EVIDENCE_PROVENANCE = [
  'benchmark_run',
  'independent_run',
  'lab_reported',
  'third_party_aggregate',
  'unclear',
] as const;

export const MODEL_MATCH_STATUS = ['matched', 'unmatched', 'ambiguous'] as const;

export const BenchmarkEvidenceSchema = z.object({
  source_slug: z.string().min(1),
  evaluator: z.string().min(1),
  provenance_class: z.enum(EVIDENCE_PROVENANCE),
  benchmark_family: z.string().min(1),
  benchmark_version: z.string().min(1),
  category: z.string().min(1),
  metric_key: z.string().min(1),
  raw_model_id: z.string().min(1),
  canonical_id: z.string().min(1).nullable(),
  model_match_status: z.enum(MODEL_MATCH_STATUS),
  model_match_confidence: z.number().min(0).max(1).nullable(),
  score: z.number().finite(),
  score_unit: z.string().min(1),
  source_url: z.string().url(),
  published_at: z.string().datetime({ offset: true }),
  retrieved_at: z.string().datetime({ offset: true }),
  protocol_metadata: z.record(z.string(), z.unknown()),
});

export type BenchmarkEvidence = z.infer<typeof BenchmarkEvidenceSchema>;

export function validateBenchmarkEvidence(
  evidence: BenchmarkEvidence
): BenchmarkEvidence {
  return BenchmarkEvidenceSchema.parse(evidence);
}
