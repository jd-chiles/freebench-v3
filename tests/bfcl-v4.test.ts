import { describe, expect, it } from 'vitest';
import { parseBfclV4Csv, BFCL_V4_CATEGORIES } from '@/lib/benchmarks/shadow/bfcl-v4';

const columns = [
  'Non-Live AST Acc', 'Non-Live Simple AST', 'Non-Live Multiple AST', 'Non-Live Parallel AST', 'Non-Live Parallel Multiple AST',
  'Live Acc', 'Live Simple AST', 'Live Multiple AST', 'Live Parallel AST', 'Live Parallel Multiple AST',
  'Multi Turn Acc', 'Multi Turn Base', 'Multi Turn Miss Func', 'Multi Turn Miss Param', 'Multi Turn Long Context',
  'Web Search Acc', 'Web Search Base', 'Web Search No Snippet', 'Memory Acc', 'Memory KV', 'Memory Vector',
  'Memory Recursive Summarization', 'Relevance Detection', 'Irrelevance Detection', 'Format Sensitivity Max Delta',
  'Format Sensitivity Standard Deviation',
];
const header = ['Rank', 'Overall Acc', 'Model', ...columns].join(',');
const retrievedAt = '2026-12-20T20:00:00.000Z';

describe('parseBfclV4Csv', () => {
  it('preserves category cells and omits the source overall score', () => {
    const values = columns.map((_, index) => index === 0 ? '0%' : index === 1 ? 'N/A' : `${index + 30}%`);
    const csv = `${header}\n1,77.47%,"model alpha (FC)",${values.join(',')}`;
    const rows = parseBfclV4Csv(csv, retrievedAt);
    expect(rows).toHaveLength(columns.length - 1);
    expect(rows[0]).toMatchObject({ source_slug: 'bfcl-v4', benchmark_version: '20260412', raw_model_id: 'model alpha (FC)', score: 0, score_unit: 'percent' });
    expect(rows.some((row) => row.category === 'overall_accuracy')).toBe(false);
    expect(rows[0]?.protocol_metadata.source_category_column).toBe('Non-Live AST Acc');
  });

  it('requires the full category schema and rejects malformed or conflicting data', () => {
    expect(() => parseBfclV4Csv('Model,Overall Acc\na,80%', retrievedAt)).toThrow('missing required columns');
    const bad = `${header}\n1,80%,alpha,${columns.map((_, i) => i === 0 ? '101%' : '50%').join(',')}`;
    expect(() => parseBfclV4Csv(bad, retrievedAt)).toThrow('Invalid BFCL V4 score');
    const row = `1,80%,alpha,${columns.map(() => '50%').join(',')}`;
    expect(() => parseBfclV4Csv(`${header}\n${row}\n${row.replace('50%', '51%')}`, retrievedAt)).toThrow('Conflicting duplicate BFCL V4 row');
  });

  it('documents its category schema and parses the real official source shape', () => {
    expect(BFCL_V4_CATEGORIES).toHaveLength(columns.length);
    const one = `${header}\n1,77.47%,model,${columns.map(() => 'N/A').join(',')}`;
    expect(parseBfclV4Csv(one, retrievedAt)).toEqual([]);
  });
});
