import { describe, expect, it } from 'vitest';
import {
  LIVEBENCH2_RELEASE,
  parseLiveBench2Csv,
} from '@/lib/benchmarks/shadow/livebench2';

const headers =
  'model,long_agentic,reasoning,coding,browser,data_analysis,research,design';
const retrievedAt = '2026-12-20T14:00:00.000Z';

describe('parseLiveBench2Csv', () => {
  it('returns no evidence for a header-only release table', () => {
    expect(parseLiveBench2Csv(headers, LIVEBENCH2_RELEASE, retrievedAt)).toEqual([]);
  });

  it('preserves every populated category, including a real zero, and omits missing cells', () => {
    const csv = [
      headers,
      'model/alpha,80,70,0,60,n/a,90,',
      'model/beta,81,71,72,61,82,91,65',
    ].join('\n');

    const evidence = parseLiveBench2Csv(csv, LIVEBENCH2_RELEASE, retrievedAt);

    expect(evidence).toHaveLength(12);
    expect(evidence.find((row) => row.raw_model_id === 'model/alpha' && row.category === 'coding')?.score).toBe(0);
    expect(evidence.some((row) => row.raw_model_id === 'model/alpha' && row.category === 'data_analysis')).toBe(false);
    expect(evidence[0]).toMatchObject({
      source_slug: 'livebench2',
      evaluator: 'LiveBench',
      provenance_class: 'benchmark_run',
      benchmark_family: 'livebench-2.0',
      benchmark_version: LIVEBENCH2_RELEASE,
      canonical_id: null,
      model_match_status: 'unmatched',
      score_unit: 'percent',
      source_url: `https://livebench.ai/data/${LIVEBENCH2_RELEASE}/table.csv`,
      published_at: '2026-12-16T00:00:00.000Z',
      retrieved_at: retrievedAt,
    });
  });

  it('handles quoted model identifiers and is stable on duplicate identical rows', () => {
    const csv = [
      headers,
      '"provider/model,variant",1,2,3,4,5,6,7',
      '"provider/model,variant",1,2,3,4,5,6,7',
    ].join('\n');

    expect(parseLiveBench2Csv(csv, LIVEBENCH2_RELEASE, retrievedAt)).toHaveLength(7);
  });

  it('rejects conflicting duplicate values', () => {
    const csv = [
      headers,
      'model/alpha,80,70,60,60,50,90,70',
      'model/alpha,80,70,61,60,50,90,70',
    ].join('\n');

    expect(() => parseLiveBench2Csv(csv, LIVEBENCH2_RELEASE, retrievedAt)).toThrow(
      'Conflicting duplicate LiveBench 2.0 row'
    );
  });

  it('rejects missing required categories, invalid scores, and invalid release dates', () => {
    expect(() => parseLiveBench2Csv('model,coding\na,50', LIVEBENCH2_RELEASE, retrievedAt)).toThrow(
      'missing required columns'
    );
    expect(() => parseLiveBench2Csv(`${headers}\na,101,70,60,60,50,90,70`, LIVEBENCH2_RELEASE, retrievedAt)).toThrow(
      'Invalid LiveBench 2.0 score'
    );
    expect(() => parseLiveBench2Csv(headers, '20260230', retrievedAt)).toThrow(
      'Invalid LiveBench 2.0 release date'
    );
  });
});
