import { NextResponse } from 'next/server';
import { z } from 'zod';
import { CORS_HEADERS } from '@/lib/api/router';
import { getProvidersConfig } from '@/lib/providers/types';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { getSupabaseAnonClient } from '@/lib/supabase/client';

const HealthReportItemSchema = z.object({
  provider_slug: z.string().min(1).max(40),
  provider_model_id: z.string().min(1).max(200),
  ok: z.boolean(),
  ttft_ms: z.number().int().min(1).max(120_000).nullable().optional(),
  http_status: z.number().int().min(100).max(599).nullable().optional(),
});

const ReportHealthSchema = z.object({
  reports: z.array(HealthReportItemSchema).min(1).max(20),
});

const pending = new Set<string>();
const REPORT_COOLDOWN_MS = 60_000;
const recentHealthByKey = new Map<string, number>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Records opt-in crowdsourced endpoint health & TTFT telemetry with 60s per-IP/endpoint deduplication.
 */
export async function POST(request: Request) {
  const rawBody = await request.json().catch(() => null);
  const parsed = ReportHealthSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid health telemetry payload' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const providersConfig = getProvidersConfig();
  for (const item of parsed.data.reports) {
    if (!Object.hasOwn(providersConfig, item.provider_slug)) {
      return NextResponse.json(
        { error: `Unknown provider_slug: ${item.provider_slug}` },
        { status: 400, headers: CORS_HEADERS }
      );
    }
  }

  const now = Date.now();
  const ip = getClientIp(request);
  const acceptedRows: Array<{
    provider_slug: string;
    provider_model_id: string;
    ok: boolean;
    http_status: number | null;
    ttft_ms: number | null;
    tokens_per_sec: null;
    error_message: string | null;
    probed_at: string;
  }> = [];
  const keys = new Set<string>();
  let deduplicated = 0;
  const probedAt = new Date(now).toISOString();

  for (const item of parsed.data.reports) {
    const dedupKey = `${ip}:${item.provider_slug}:${item.provider_model_id}`;
    const lastSeen = recentHealthByKey.get(dedupKey);
    if (keys.has(dedupKey) || (lastSeen && now - lastSeen < REPORT_COOLDOWN_MS)) {
      deduplicated += 1;
      continue;
    }
    keys.add(dedupKey);
    acceptedRows.push({
      provider_slug: item.provider_slug,
      provider_model_id: item.provider_model_id,
      ok: item.ok,
      http_status: item.http_status ?? (item.ok ? 200 : null),
      ttft_ms: item.ttft_ms ?? null,
      tokens_per_sec: null,
      error_message: item.ok
        ? null
        : item.http_status
          ? `Crowdsourced HTTP ${item.http_status}`
          : 'Crowdsourced failure',
      probed_at: probedAt,
    });
  }

  if (recentHealthByKey.size > 1_000) {
    for (const [key, ts] of recentHealthByKey.entries()) {
      if (now - ts >= REPORT_COOLDOWN_MS) {
        recentHealthByKey.delete(key);
      }
    }
  }

  if (acceptedRows.length > 0) {
    if ([...keys].some(key => pending.has(key))) {
      return NextResponse.json({ error: 'Report in progress' }, { status: 409, headers: CORS_HEADERS });
    }
    for (const key of keys) pending.add(key);
    try {
      const client =
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() &&
        process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
          ? getSupabaseAdminClient()
          : getSupabaseAnonClient();

      if (!client) throw new Error('No storage');
      const { error } = await client.from('endpoint_probes').insert(acceptedRows);
      if (error) throw error;
      for (const key of keys) recentHealthByKey.set(key, Date.now());
    } catch {
      return NextResponse.json(
        { error: 'Unable to store reports', accepted: 0 },
        { status: 503, headers: CORS_HEADERS }
      );
    } finally {
      for (const key of keys) pending.delete(key);
    }
  }

  return NextResponse.json(
    { ok: true, accepted: acceptedRows.length, deduplicated },
    { headers: CORS_HEADERS }
  );
}
