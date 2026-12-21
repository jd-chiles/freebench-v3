import { parse } from 'csv-parse/sync';
import { parseBenchmarkPercentage } from '@/lib/benchmarks/percentage';
import { validateBenchmarkEvidence, type BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';
import { fetchTextWithTimeout } from '@/lib/providers/http';

export const BFCL_V4_RELEASE = '20260412';
export const BFCL_V4_SOURCE_URL = 'https://gorilla.cs.berkeley.edu/data_overall.csv';
export const BFCL_V4_LEADERBOARD_URL = 'https://gorilla.cs.berkeley.edu/leaderboard';
export const BFCL_V4_ATTRIBUTION = 'Berkeley Function Calling Leaderboard (BFCL V4), UC Berkeley Gorilla. Source data: https://gorilla.cs.berkeley.edu/data_overall.csv';
const MAX_CSV_BYTES = 2 * 1024 * 1024;

const CATEGORY_COLUMNS = [
  ['Non-Live AST Acc', 'non_live_ast_accuracy'],
  ['Non-Live Simple AST', 'non_live_simple_ast'],
  ['Non-Live Multiple AST', 'non_live_multiple_ast'],
  ['Non-Live Parallel AST', 'non_live_parallel_ast'],
  ['Non-Live Parallel Multiple AST', 'non_live_parallel_multiple_ast'],
  ['Live Acc', 'live_accuracy'],
  ['Live Simple AST', 'live_simple_ast'],
  ['Live Multiple AST', 'live_multiple_ast'],
  ['Live Parallel AST', 'live_parallel_ast'],
  ['Live Parallel Multiple AST', 'live_parallel_multiple_ast'],
  ['Multi Turn Acc', 'multi_turn_accuracy'],
  ['Multi Turn Base', 'multi_turn_base'],
  ['Multi Turn Miss Func', 'multi_turn_miss_function'],
  ['Multi Turn Miss Param', 'multi_turn_miss_parameter'],
  ['Multi Turn Long Context', 'multi_turn_long_context'],
  ['Web Search Acc', 'web_search_accuracy'],
  ['Web Search Base', 'web_search_base'],
  ['Web Search No Snippet', 'web_search_no_snippet'],
  ['Memory Acc', 'memory_accuracy'],
  ['Memory KV', 'memory_kv'],
  ['Memory Vector', 'memory_vector'],
  ['Memory Recursive Summarization', 'memory_recursive_summarization'],
  ['Relevance Detection', 'relevance_detection'],
  ['Irrelevance Detection', 'irrelevance_detection'],
  ['Format Sensitivity Max Delta', 'format_sensitivity_max_delta'],
  ['Format Sensitivity Standard Deviation', 'format_sensitivity_standard_deviation'],
] as const;

export const BFCL_V4_CATEGORIES = CATEGORY_COLUMNS.map(([, category]) => category);

function missing(value: string | undefined): boolean {
  return value === undefined || value.trim() === '' || ['n/a', 'na', 'null'].includes(value.trim().toLowerCase());
}

export function parseBfclV4Csv(csvText: string, retrievedAt = new Date().toISOString()): BenchmarkEvidence[] {
  const retrievedDate = new Date(retrievedAt);
  if (!Number.isFinite(retrievedDate.getTime())) throw new Error('Invalid BFCL V4 retrieval timestamp');
  const records = parse(csvText, { columns: true, skip_empty_lines: true, trim: true, bom: true }) as Array<Record<string, string>>;
  if (records.length === 0) return [];
  const headers = Object.keys(records[0] ?? {});
  const required = ['Model', ...CATEGORY_COLUMNS.map(([column]) => column)];
  const absent = required.filter((column) => !headers.includes(column));
  if (absent.length) throw new Error(`BFCL V4 CSV missing required columns: ${absent.join(', ')}`);

  const evidence: BenchmarkEvidence[] = [];
  const seen = new Map<string, number>();
  for (const row of records) {
    const rawModelId = row.Model?.trim();
    if (!rawModelId) continue;
    for (const [column, category] of CATEGORY_COLUMNS) {
      const rawScore = row[column];
      if (missing(rawScore)) continue;
      const score = parseBenchmarkPercentage(rawScore);
      if (score === null) throw new Error(`Invalid BFCL V4 score for ${rawModelId}/${category}: ${rawScore}`);
      const key = `${rawModelId}:${category}`;
      const previous = seen.get(key);
      if (previous !== undefined) {
        if (previous !== score) throw new Error(`Conflicting duplicate BFCL V4 row for ${key}`);
        continue;
      }
      seen.set(key, score);
      evidence.push(validateBenchmarkEvidence({
        source_slug: 'bfcl-v4',
        evaluator: 'Berkeley Function Calling Leaderboard',
        provenance_class: 'third_party_aggregate',
        benchmark_family: 'bfcl-v4',
        benchmark_version: BFCL_V4_RELEASE,
        category,
        metric_key: `bfcl_v4_${category}`,
        raw_model_id: rawModelId,
        canonical_id: null,
        model_match_status: 'unmatched',
        model_match_confidence: null,
        score,
        score_unit: 'percent',
        source_url: BFCL_V4_SOURCE_URL,
        published_at: '2026-04-12T00:00:00.000Z',
        retrieved_at: retrievedDate.toISOString(),
        protocol_metadata: {
          source_category_column: column,
          source_leaderboard_url: BFCL_V4_LEADERBOARD_URL,
          source_update_date: '2026-04-12',
          attribution: BFCL_V4_ATTRIBUTION,
          freshness_note: 'Official leaderboard last updated 2026-04-12; this snapshot is not current to 2026-12-20.',
          aggregate_policy: 'Source Overall Acc, rank, cost and latency are excluded from evidence rows.',
        },
      }));
    }
  }
  return evidence;
}

export async function fetchBfclV4Evidence(): Promise<BenchmarkEvidence[]> {
  const csvText = await fetchTextWithTimeout(BFCL_V4_SOURCE_URL, {}, 20_000);
  if (Buffer.byteLength(csvText, 'utf8') > MAX_CSV_BYTES) throw new Error(`BFCL V4 CSV exceeds ${MAX_CSV_BYTES}-byte safety limit`);
  const evidence = parseBfclV4Csv(csvText);
  if (evidence.length === 0) throw new Error('BFCL V4 returned no category evidence');
  return evidence;
}
