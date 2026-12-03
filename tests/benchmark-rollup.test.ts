import { describe, expect, it, vi } from 'vitest';
import {
  indexBenchmarkScores,
  keepCurrentLiveBenchScores,
  readAllBenchmarkRows,
} from '@/lib/benchmarks/rollup';

describe('benchmark score rollup', () => {
  it('reads every row when PostgREST caps responses below the requested page size', async () => {
    const rows = Array.from({ length: 1203 }, (_, id) => ({ id }));
    const fetchPage = vi.fn(async (from: number, to: number) => ({
      data: rows.slice(from, Math.min(to + 1, from + 250)),
      error: null,
    }));

    await expect(readAllBenchmarkRows('models', fetchPage)).resolves.toEqual(rows);
    expect(fetchPage.mock.calls.map(([from]) => from)).toEqual([0, 250, 500, 750, 1000, 1203]);
  });

  it('fails a rollup when any page fails instead of dropping scores', async () => {
    const fetchPage = vi.fn()
      .mockResolvedValueOnce({ data: [{ id: 1 }], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'database offline' } });

    await expect(readAllBenchmarkRows('models', fetchPage)).rejects.toThrow('models: database offline');
  });

  it('accepts each metric only from its source and preserves real scores of zero', () => {
    const rows = [
      { canonical_id: 'model', source: 'epoch', metric_key: 'eci_score', score: '141.2' },
      { canonical_id: 'model', source: 'bfcl', metric_key: 'eci_score', score: 100 },
      { canonical_id: 'model', source: 'livebench', metric_key: 'livebench_coding', score: 0 },
      { canonical_id: 'model', source: 'freebench_eval', metric_key: 'livebench_coding', score: 100 },
      { canonical_id: 'model', source: 'freebench_eval', metric_key: 'fb_eval_score', score: null },
      { canonical_id: 'model', source: 'bfcl', metric_key: 'constructor', score: 88 },
    ];
    const expected = { eci_score: 141.2, livebench_coding: 0 };

    expect(indexBenchmarkScores(rows).get('model')).toEqual(expected);
    expect(indexBenchmarkScores([...rows].reverse()).get('model')).toEqual(expected);
  });

  it('skips older LiveBench rows while allowing corrections and backfill', () => {
    const row = {
      canonical_id: 'model',
      source: 'livebench',
      metric_key: 'livebench_coding',
      release_tag: '2026_06_25',
    };
    const older = { ...row, release_tag: '2026_05_28' };
    const newer = { ...row, release_tag: '2026_07_30' };
    const backfill = { ...older, canonical_id: 'unscored-model' };
    const differentSource = { ...older, source: 'bfcl', metric_key: 'bfcl_overall' };

    expect(keepCurrentLiveBenchScores(
      [older, row, newer, backfill, differentSource],
      [row],
    )).toEqual([row, newer, backfill, differentSource]);
  });
});
