import { parse } from 'csv-parse/sync';
import { parseBenchmarkPercentage } from '@/lib/benchmarks/percentage';
import {
  validateBenchmarkEvidence,
  type BenchmarkEvidence,
} from '@/lib/benchmarks/shadow-evidence';
import { fetchTextWithTimeout } from '@/lib/providers/http';

export const LIVEBENCH2_RELEASE = '20261216';
export const LIVEBENCH2_BASE_URL = 'https://livebench.ai/data';
export const LIVEBENCH2_ATTRIBUTION =
  'LiveBench 2.0 results, CC BY 4.0. Source: https://livebench.ai/';
const MAX_CSV_BYTES = 2 * 1024 * 1024;

export const LIVEBENCH2_CATEGORIES = [
  'long_agentic',
  'reasoning',
  'coding',
  'browser',
  'data_analysis',
  'research',
  'design',
] as const;

export type LiveBench2Category = (typeof LIVEBENCH2_CATEGORIES)[number];

const MODEL_COLUMN = 'model';

function releasePublishedAt(releaseTag: string): string {
  if (!/^\d{8}$/.test(releaseTag)) {
    throw new Error(`Invalid LiveBench 2.0 release tag: ${releaseTag}`);
  }
  const year = releaseTag.slice(0, 4);
  const month = releaseTag.slice(4, 6);
  const day = releaseTag.slice(6, 8);
  const iso = `${year}-${month}-${day}T00:00:00.000Z`;
  if (new Date(iso).toISOString() !== iso) {
    throw new Error(`Invalid LiveBench 2.0 release date: ${releaseTag}`);
  }
  return iso;
}

function isMissingCell(value: string | undefined): boolean {
  return value === undefined || value.trim() === '' || value.trim().toLowerCase() === 'n/a';
}

export function parseLiveBench2Csv(
  csvText: string,
  releaseTag: string = LIVEBENCH2_RELEASE,
  retrievedAt: string = new Date().toISOString()
): BenchmarkEvidence[] {
  const publishedAt = releasePublishedAt(releaseTag);
  const retrievedDate = new Date(retrievedAt);
  if (!Number.isFinite(retrievedDate.getTime())) {
    throw new Error('Invalid LiveBench 2.0 retrieval timestamp');
  }

  const rows = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  }) as Array<Record<string, string>>;
  if (rows.length === 0) return [];

  const headers = Object.keys(rows[0] ?? {}).map((header) => header.toLowerCase());
  const missingCategories = LIVEBENCH2_CATEGORIES.filter((category) => !headers.includes(category));
  if (!headers.includes(MODEL_COLUMN) || missingCategories.length > 0) {
    throw new Error(
      `LiveBench 2.0 CSV missing required columns: ${[
        ...(!headers.includes(MODEL_COLUMN) ? [MODEL_COLUMN] : []),
        ...missingCategories,
      ].join(', ')}`
    );
  }

  const sourceUrl = `${LIVEBENCH2_BASE_URL}/${releaseTag}/table.csv`;
  const evidence: BenchmarkEvidence[] = [];
  const seen = new Map<string, number>();

  for (const row of rows) {
    const rawModelId = row[MODEL_COLUMN]?.trim();
    if (!rawModelId) continue;

    for (const category of LIVEBENCH2_CATEGORIES) {
      const rawScore = row[category];
      if (isMissingCell(rawScore)) continue;

      const score = parseBenchmarkPercentage(rawScore);
      if (score === null) {
        throw new Error(`Invalid LiveBench 2.0 score for ${rawModelId}/${category}: ${rawScore}`);
      }

      const key = `${rawModelId}:${category}`;
      const previous = seen.get(key);
      if (previous !== undefined) {
        if (previous !== score) {
          throw new Error(`Conflicting duplicate LiveBench 2.0 row for ${key}`);
        }
        continue;
      }
      seen.set(key, score);

      evidence.push(
        validateBenchmarkEvidence({
          source_slug: 'livebench2',
          evaluator: 'LiveBench',
          provenance_class: 'benchmark_run',
          benchmark_family: 'livebench-2.0',
          benchmark_version: releaseTag,
          category,
          metric_key: `livebench2_${category}`,
          raw_model_id: rawModelId,
          canonical_id: null,
          model_match_status: 'unmatched',
          model_match_confidence: null,
          score,
          score_unit: 'percent',
          source_url: sourceUrl,
          published_at: publishedAt,
          retrieved_at: retrievedDate.toISOString(),
          protocol_metadata: {
            score_scope: 'single LiveBench 2.0 suite result',
            attribution: LIVEBENCH2_ATTRIBUTION,
          },
        })
      );
    }
  }

  return evidence;
}

export async function fetchLiveBench2Evidence(): Promise<BenchmarkEvidence[]> {
  const url = `${LIVEBENCH2_BASE_URL}/${LIVEBENCH2_RELEASE}/table.csv`;
  const csvText = await fetchTextWithTimeout(url, {}, 20_000);
  if (Buffer.byteLength(csvText, 'utf8') > MAX_CSV_BYTES) {
    throw new Error(`LiveBench 2.0 CSV exceeds the ${MAX_CSV_BYTES}-byte safety limit`);
  }
  const evidence = parseLiveBench2Csv(csvText, LIVEBENCH2_RELEASE);
  if (evidence.length === 0) {
    throw new Error(`LiveBench 2.0 ${LIVEBENCH2_RELEASE} returned no category evidence`);
  }
  return evidence;
}
