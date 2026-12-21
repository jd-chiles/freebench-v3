import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';

export interface ShadowCategoryScore {
  canonical_id: string;
  category: string;
  score: number;
  source_families: string[];
  releases: string[];
  evidence_count: number;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Builds category-only shadow scores. The newest release from each benchmark family
 * contributes at most once per model/category. No cross-category overall is inferred.
 */
export function computeShadowCategoryScores(
  evidence: readonly BenchmarkEvidence[]
): ShadowCategoryScore[] {
  const latestByFamily = new Map<string, BenchmarkEvidence>();

  for (const row of evidence) {
    if (row.model_match_status !== 'matched' || row.canonical_id === null) continue;

    const key = `${row.canonical_id}\u0000${row.category}\u0000${row.benchmark_family}`;
    const previous = latestByFamily.get(key);
    if (!previous || row.benchmark_version > previous.benchmark_version) {
      latestByFamily.set(key, row);
    } else if (
      row.benchmark_version === previous.benchmark_version &&
      row.score !== previous.score
    ) {
      throw new Error(`Conflicting shadow evidence for ${key} at ${row.benchmark_version}`);
    }
  }

  const byModelCategory = new Map<string, BenchmarkEvidence[]>();
  for (const row of latestByFamily.values()) {
    const key = `${row.canonical_id}\u0000${row.category}`;
    const bucket = byModelCategory.get(key) ?? [];
    bucket.push(row);
    byModelCategory.set(key, bucket);
  }

  return [...byModelCategory.entries()]
    .map(([key, rows]) => {
      const [canonicalId = '', category = ''] = key.split('\u0000');
      const score = rows.reduce((sum, row) => sum + row.score, 0) / rows.length;
      return {
        canonical_id: canonicalId,
        category,
        score: roundTwo(score),
        source_families: [...new Set(rows.map((row) => row.benchmark_family))].sort(),
        releases: [...new Set(rows.map((row) => row.benchmark_version))].sort(),
        evidence_count: rows.length,
      };
    })
    .sort((a, b) =>
      a.canonical_id.localeCompare(b.canonical_id) || a.category.localeCompare(b.category)
    );
}
