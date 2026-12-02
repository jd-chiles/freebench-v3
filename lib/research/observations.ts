import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import { isProbeAccountError } from '@/lib/probes/canary';
import { getSupabaseAnonClient } from '@/lib/supabase/client';
import { getPreviousUtcMonth, summarizeMonthlyObservations, summarizeProbeSamples } from './summary';

export const AVAILABILITY_DATA_PATH = '/api/v1/research/availability';
export const AVAILABILITY_PAGE_PATH = '/research/free-llm-availability';

const pageSize = 500;
const timestamp = z.string().datetime({ offset: true });
const probeSchema = z.object({
  provider_slug: z.string(),
  provider_model_id: z.string(),
  probed_at: timestamp,
  ok: z.boolean(),
  http_status: z.number().int().nullable(),
  ttft_ms: z.number().nonnegative().nullable(),
  tokens_per_sec: z.number().nonnegative().nullable(),
  discovered_rpm: z.number().int().positive().nullable(),
  discovered_rpd: z.number().int().positive().nullable(),
  discovered_tpm: z.number().int().positive().nullable(),
});
const syncSchema = z.object({
  status: z.enum(['success', 'partial', 'failed']),
  completed_at: timestamp,
  providers_succeeded: z.number().int().nonnegative(),
});
const eventSchema = z.object({
  event_type: z.enum(['model_added', 'model_dropped', 'quota_changed']),
  provider_slug: z.string(),
  detected_at: timestamp,
});

async function readObservations<Row>(
  schema: z.ZodType<Row>,
  readPage: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Row[] | null> {
  const records: Row[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await readPage(from, from + pageSize - 1);
    if (error) return null;
    const parsed = z.array(schema).safeParse(data);
    if (!parsed.success) return null;
    records.push(...parsed.data);
    if (parsed.data.length < pageSize) return records;
  }
}

async function fetchProbeResearch() {
  const db = getSupabaseAnonClient();
  if (!db) return null;
  const now = Date.now();
  const period = {
    start: new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString(),
    end: new Date(now).toISOString(),
  };

  const rows = await readObservations(probeSchema, (from, to) => db
    .from('endpoint_probes')
    .select('provider_slug, provider_model_id, probed_at, ok, http_status, ttft_ms, tokens_per_sec, discovered_rpm, discovered_rpd, discovered_tpm')
    .gte('probed_at', period.start)
    .lt('probed_at', period.end)
    .order('id')
    .range(from, to));
  if (!rows) return null;
  const samples = rows.filter((sample) => !isProbeAccountError(sample));

  return {
    schemaVersion: 1,
    source: 'FreeBench rotating endpoint canaries',
    period,
    sampleCount: samples.length,
    measurementNotes: {
      ttft_ms: 'Time to first model output in milliseconds. Legacy samples used the first streamed chunk as a proxy.',
      tokens_per_sec: 'Legacy wire-byte throughput estimate. New samples leave this field null.',
      discovered_limits: 'Rate limits reported by response headers for the request and account used.',
    },
    providers: summarizeProbeSamples(samples),
    samples,
  };
}

const getCachedProbeResearch = unstable_cache(fetchProbeResearch, ['freebench-probe-research'], {
  revalidate: 3600,
  tags: ['leaderboard'],
});

export async function getProbeResearch() {
  if (!getSupabaseAnonClient()) return null;
  return getCachedProbeResearch();
}

async function fetchMonthlyReport(start: string, end: string, days: number) {
  const db = getSupabaseAnonClient();
  if (!db) return null;

  const [syncs, events] = await Promise.all([
    readObservations(syncSchema, (from, to) => db
      .from('sync_runs')
      .select('status, completed_at, providers_succeeded')
      .gte('completed_at', start)
      .lt('completed_at', end)
      .in('status', ['success', 'partial', 'failed'])
      .or('providers_succeeded.gt.0,providers_failed.gt.0')
      .order('id')
      .range(from, to)),
    readObservations(eventSchema, (from, to) => db
      .from('availability_events')
      .select('event_type, provider_slug, detected_at')
      .gte('detected_at', start)
      .lt('detected_at', end)
      .in('event_type', ['model_added', 'model_dropped', 'quota_changed'])
      .not('provider_slug', 'is', null)
      .order('id')
      .range(from, to)),
  ]);
  if (!syncs || !events) return null;
  const summary = summarizeMonthlyObservations(syncs, events);
  if (!summary.coveredDays && !events.length) return null;
  return { start, end, days, ...summary };
}

const getMonthlyReport = unstable_cache(fetchMonthlyReport, ['freebench-monthly-inference-report'], {
  revalidate: 3600,
  tags: ['leaderboard'],
});

export async function getLatestMonthlyReport() {
  if (!getSupabaseAnonClient()) return null;
  const { start, end, days } = getPreviousUtcMonth(new Date());
  return getMonthlyReport(start, end, days);
}
