import { describe, expect, it } from 'vitest';
import snapshot from '@/data/seed-snapshot.json';
import { computeCohortCompositeScores, type CompositeScoreInput } from '@/lib/scoring/composite';

type CatalogRow = CompositeScoreInput & { id: string };

const catalog: CatalogRow[] = snapshot.models.map((model) => ({
  id: model.canonical_id,
  eci: model.eci_score,
  livebenchGlobal: model.livebench_global,
  bfclOverall: model.bfcl_overall,
}));

function qualifiedRanking(cohort: CatalogRow[]) {
  return computeCohortCompositeScores(cohort)
    .map((score, index) => ({ ...score, id: cohort[index]!.id }))
    .filter((score) => score.coverageCount >= 2)
    .sort((left, right) =>
      (right.freebenchScore ?? -1) - (left.freebenchScore ?? -1) || left.id.localeCompare(right.id)
    );
}

describe('composite ranking sensitivity', () => {
  it('preserves the qualified ranking when the input arrives in a different order', () => {
    expect(qualifiedRanking([...catalog].reverse())).toEqual(qualifiedRanking(catalog));
  });

  it.each(['eci', 'livebenchGlobal', 'bfclOverall'] as const)(
    'recomputes qualification after removing %s without turning missing data into zero',
    (source) => {
      const missingSource = catalog.map((row) => ({ ...row, [source]: null }));
      const expected = missingSource.filter(({ eci, livebenchGlobal, bfclOverall }) =>
        [eci, livebenchGlobal, bfclOverall].filter((value) => value != null).length === 2
      );
      const ranking = qualifiedRanking(missingSource);
      expect(ranking.map(({ id }) => id).sort()).toEqual(expected.map(({ id }) => id).sort());
      expect(ranking.every(({ freebenchScore }) =>
        freebenchScore !== null && freebenchScore >= 0 && freebenchScore <= 100
      )).toBe(true);
    }
  );

  it('keeps a single-source outlier outside the qualified cohort', () => {
    const outlier = { id: 'synthetic-outlier', eci: 225, livebenchGlobal: null, bfclOverall: null };
    const ranking = qualifiedRanking([...catalog, outlier]);
    expect(ranking.map(({ id }) => id).sort()).toEqual(
      qualifiedRanking(catalog).map(({ id }) => id).sort()
    );
  });
});
