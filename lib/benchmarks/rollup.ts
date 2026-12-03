import type { BenchmarkMetricKey, BenchmarkSource } from './types';

const PAGE_SIZE = 500;

export async function readAllBenchmarkRows<Row>(
  context: string,
  readPage: (from: number, to: number) => PromiseLike<{
    data: Row[] | null;
    error: { message: string } | null;
  }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const from = rows.length;
    const { data, error } = await readPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${context}: ${error.message}`);
    if (!data) throw new Error(`${context}: missing page at offset ${from}`);
    if (data.length === 0) return rows;
    rows.push(...data);
  }
}

const SOURCE_BY_METRIC = {
  eci_score: 'epoch',
  livebench_global: 'livebench',
  livebench_coding: 'livebench',
  livebench_reasoning: 'livebench',
  livebench_math: 'livebench',
  livebench_if: 'livebench',
  livebench_data: 'livebench',
  bfcl_overall: 'bfcl',
  aider_polyglot: 'aider',
  swebench_verified: 'swebench',
  fb_eval_score: 'freebench_eval',
  fb_eval_coding: 'freebench_eval',
  fb_eval_tools: 'freebench_eval',
  fb_eval_if: 'freebench_eval',
  fb_eval_reasoning: 'freebench_eval',
} as const satisfies Record<BenchmarkMetricKey, BenchmarkSource>;

function isKnownMetric(metric: string): metric is BenchmarkMetricKey {
  return Object.hasOwn(SOURCE_BY_METRIC, metric);
}

export function indexBenchmarkScores(rows: ReadonlyArray<{
  readonly canonical_id: string;
  readonly source: string;
  readonly metric_key: string;
  readonly score: number | string | null;
}>): Map<string, Partial<Record<BenchmarkMetricKey, number>>> {
  const scores = new Map<string, Partial<Record<BenchmarkMetricKey, number>>>();
  for (const { canonical_id, source, metric_key, score } of rows) {
    if (!isKnownMetric(metric_key) || SOURCE_BY_METRIC[metric_key] !== source) continue;
    if (score === null || (typeof score === 'string' && score.trim() === '')) continue;
    const value = Number(score);
    if (!Number.isFinite(value)) continue;
    const bucket = scores.get(canonical_id) ?? {};
    bucket[metric_key] = value;
    scores.set(canonical_id, bucket);
  }
  return scores;
}

interface BenchmarkReleaseRow {
  readonly canonical_id: string;
  readonly metric_key: string;
  readonly release_tag: string | null;
}

function scoreKey(row: BenchmarkReleaseRow): string {
  return `${row.canonical_id}:${row.metric_key}`;
}

/** A fallback download can fill gaps but should never move a score to an older task release. */
export function keepCurrentLiveBenchScores<Row extends BenchmarkReleaseRow & {
  readonly source: string;
}>(
  candidates: readonly Row[],
  storedLiveBench: readonly BenchmarkReleaseRow[],
): Row[] {
  const releaseByScore = new Map(storedLiveBench.map((row) => [scoreKey(row), row.release_tag]));
  return candidates.filter((row) => {
    if (row.source !== 'livebench') return true;
    const storedRelease = releaseByScore.get(scoreKey(row));
    return !storedRelease || (row.release_tag !== null && row.release_tag >= storedRelease);
  });
}
