import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import {
  fetchJsonWithTimeout,
  fetchTextWithTimeout,
  formatErrorMessage,
} from '@/lib/providers/http';
import { APP_USER_AGENT } from '@/lib/version';
import { parseBenchmarkPercentage } from './percentage';
import {
  getBenchmarksConfig,
  type BenchmarkMetricKey,
  type BenchmarkObservation,
  type BenchmarkPollResult,
} from './types';

const GitHubContentItemSchema = z.object({
  name: z.string(),
});

const CategoriesJsonSchema = z.record(z.string(), z.array(z.string()));

function mapCategoryToMetricKey(categoryName: string): BenchmarkMetricKey | null {
  const lower = categoryName.toLowerCase().trim();
  if (lower === 'coding') return 'livebench_coding';
  if (lower.includes('reasoning')) return 'livebench_reasoning';
  if (lower.includes('math')) return 'livebench_math';
  if (lower === 'if' || lower.includes('instruction')) return 'livebench_if';
  if (lower.includes('data')) return 'livebench_data';
  return null;
}

/**
 * Parses LiveBench `table_<date>.csv` and `categories_<date>.json` into per-category
 * averages and a `livebench_global` mean when all release categories have scores.
 */
export function parseLiveBenchData(
  csvText: string,
  categoriesMap: Record<string, string[]>,
  releaseTag: string
): BenchmarkObservation[] {
  const rows = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as Array<Record<string, string>>;

  if (rows.length === 0) return [];
  const firstRow = rows[0];
  if (!firstRow) return [];

  const headers = Object.keys(firstRow);
  const modelCol =
    headers.find((h) => h.toLowerCase().trim() === 'model') ??
    headers.find((h) => h.toLowerCase().includes('model')) ??
    headers[0];

  if (!modelCol) {
    throw new Error('LiveBench CSV missing model column');
  }

  const observations: BenchmarkObservation[] = [];
  const categories = Object.entries(categoriesMap);

  for (const row of rows) {
    const rawModel = row[modelCol]?.trim();
    if (!rawModel) continue;

    const categoryMeans: number[] = [];

    for (const [categoryName, taskColumns] of categories) {
      const taskScores: number[] = [];
      for (const taskCol of taskColumns) {
        const score = parseBenchmarkPercentage(row[taskCol]);
        if (score !== null) taskScores.push(score);
      }

      if (taskScores.length === 0) continue;
      const categoryMean = taskScores.reduce((sum, n) => sum + n, 0) / taskScores.length;
      categoryMeans.push(categoryMean);

      const metricKey = mapCategoryToMetricKey(categoryName);
      if (metricKey) {
        observations.push({
          source: 'livebench',
          raw_model_name: rawModel,
          metric_key: metricKey,
          score: Math.round(categoryMean * 100) / 100,
          release_tag: releaseTag,
        });
      }
    }

    if (categoryMeans.length > 0 && categoryMeans.length === categories.length) {
      const globalMean =
        Math.round(
          (categoryMeans.reduce((sum, n) => sum + n, 0) / categoryMeans.length) * 100
        ) / 100;

      observations.push({
        source: 'livebench',
        raw_model_name: rawModel,
        metric_key: 'livebench_global',
        score: globalMean,
        release_tag: releaseTag,
      });
    }
  }

  return observations;
}

const LIVEBENCH_FALLBACK_RELEASES = [
  '2026_01_08',
  '2025_11_25',
  '2025_05_30',
  '2025_04_25',
  '2025_04_02',
  '2024_11_25',
];

async function discoverLiveBenchReleases(
  githubApiUrl: string,
  fallbackRelease: string
): Promise<string[]> {
  const defaultList = [
    ...new Set([fallbackRelease, ...LIVEBENCH_FALLBACK_RELEASES]),
  ].sort((a, b) => b.localeCompare(a));

  try {
    const headers: Record<string, string> = {
      'User-Agent': APP_USER_AGENT,
    };
    const token = process.env.GITHUB_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const raw = await fetchJsonWithTimeout<unknown>(githubApiUrl, { headers }, 10_000);
    const items = z.array(GitHubContentItemSchema).parse(raw);

    const dates: string[] = [];
    for (const item of items) {
      const match = /^table_(\d{4}_\d{2}_\d{2})\.csv$/i.exec(item.name);
      if (match?.[1]) {
        dates.push(match[1]);
      }
    }

    const uniqueSorted = [...new Set(dates)].sort((a, b) => b.localeCompare(a));
    return (uniqueSorted.length > 0 ? uniqueSorted : defaultList).slice(0, 8);
  } catch {
    return defaultList.slice(0, 8);
  }
}

/**
 * Discovers and ingests recent LiveBench release CSVs + category JSONs (newest-first backfill).
 */
export async function pollLiveBench(): Promise<BenchmarkPollResult> {
  const startedAt = Date.now();
  const config = getBenchmarksConfig().livebench;

  try {
    const releases = await discoverLiveBenchReleases(
      config.github_contents_api,
      config.fallback_release
    );

    const settled = await Promise.allSettled(
      releases.map(async (release) => {
        const tableUrl = `${config.base_url}/table_${release}.csv`;
        const categoriesUrl = `${config.base_url}/categories_${release}.json`;
        const [csvText, rawCategories] = await Promise.all([
          fetchTextWithTimeout(tableUrl, {}, 20_000),
          fetchJsonWithTimeout<unknown>(categoriesUrl, {}, 15_000),
        ]);
        const categoriesMap = CategoriesJsonSchema.parse(rawCategories);
        const observations = parseLiveBenchData(csvText, categoriesMap, release);
        if (observations.length === 0) {
          throw new Error(`Parsed 0 observations from LiveBench release ${release}`);
        }
        return { release, observations };
      })
    );

    const succeeded = settled
      .filter(
        (r): r is PromiseFulfilledResult<{ release: string; observations: BenchmarkObservation[] }> =>
          r.status === 'fulfilled'
      )
      .map((r) => r.value);

    if (succeeded.length === 0) {
      const firstRejected = settled.find(
        (r): r is PromiseRejectedResult => r.status === 'rejected'
      );
      throw firstRejected ? firstRejected.reason : new Error('No LiveBench releases fetched');
    }

    const observations = succeeded.flatMap((entry) => entry.observations);
    return {
      source: 'livebench',
      ok: true,
      observations,
      release_tag: succeeded[0]!.release,
      duration_ms: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      source: 'livebench',
      ok: false,
      observations: [],
      error: formatErrorMessage(error),
      duration_ms: Date.now() - startedAt,
    };
  }
}
