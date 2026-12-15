import { describe, expect, it, vi } from 'vitest';
import { reportingClient } from './reporting-client';

vi.mock('@/lib/supabase/client', () => ({ getSupabaseAnonClient: () => reportingClient }));
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => reportingClient }));
import { POST as reportHealthPost } from '@/app/api/v1/report-health/route';
import {
  computeProviderHealthSummaries,
  detectDegradedProviders,
} from '@/lib/probes/health-summary';
import { createFreeBenchProxyServer } from '@/lib/proxy/server';
import type { LeaderboardModel, ProviderOffering } from '@/lib/supabase/types';

function makeOffering(overrides: Partial<ProviderOffering>): ProviderOffering {
  return {
    provider_slug: 'groq',
    provider_model_id: 'llama-3.3-70b-versatile',
    raw_display_name: null,
    context_window: 128_000,
    supports_tools: true,
    supports_vision: false,
    rpm_limit: '30 RPM',
    rpd_limit: '1000 RPD',
    rpm_int: 30,
    rpd_int: 1000,
    tier_type: 'always_free',
    trains_on_data: false,
    requires_credit_card: false,
    signup_url: 'https://example.com',
    zdr_available: true,
    last_checked_at: new Date().toISOString(),
    ...overrides,
  };
}

function makeModel(overrides: Partial<LeaderboardModel>): LeaderboardModel {
  return {
    canonical_id: 'llama-3.3-70b',
    display_name: 'Llama 3.3 70B',
    family: 'llama',
    parameter_count: '70B',
    context_window: 128_000,
    supports_tools: true,
    supports_vision: false,
    is_open_weights: true,
    eci_score: 70,
    livebench_global: 70,
    livebench_coding: 72,
    livebench_reasoning: 68,
    livebench_math: 65,
    livebench_if: 76,
    livebench_data: 70,
    bfcl_overall: 74,
    freebench_score: 72,
    agentic_coding_score: 71,
    benchmark_coverage: 0.9,
    updated_at: new Date().toISOString(),
    active_provider_count: 1,
    providers: [makeOffering({})],
    ...overrides,
  };
}

describe('Platform Upgrades', () => {
  it('computes provider health summaries and detects degraded providers (<80% uptime)', () => {
    const models: LeaderboardModel[] = [
      makeModel({
        canonical_id: 'm1',
        providers: [
          makeOffering({
            provider_slug: 'groq',
            provider_model_id: 'g1',
            uptime_7d: 100,
            ttft_ms: 120,
            tokens_per_sec: 150,
            rate_limit_reports_24h: 1,
          }),
          makeOffering({
            provider_slug: 'openrouter',
            provider_model_id: 'or1',
            uptime_7d: 40,
            ttft_ms: 800,
            rate_limit_reports_24h: 4,
          }),
        ],
      }),
      makeModel({
        canonical_id: 'm2',
        providers: [
          makeOffering({
            provider_slug: 'groq',
            provider_model_id: 'g2',
            uptime_7d: null,
          }),
          makeOffering({
            provider_slug: 'openrouter',
            provider_model_id: 'or2',
            uptime_7d: 60,
            ttft_ms: 1200,
            rate_limit_reports_24h: 2,
          }),
        ],
      }),
    ];

    const summaries = computeProviderHealthSummaries(models);
    const groq = summaries.find((s) => s.providerSlug === 'groq')!;
    const openrouter = summaries.find((s) => s.providerSlug === 'openrouter')!;

    expect(groq.probedCount).toBe(1);
    expect(groq.unprobedCount).toBe(1);
    expect(groq.avgUptime7d).toBe(100);
    expect(groq.medianTtftMs).toBe(120);

    expect(openrouter.probedCount).toBe(2);
    expect(openrouter.avgUptime7d).toBe(50);
    expect(openrouter.medianTtftMs).toBe(1000);
    expect(openrouter.rateLimitReports24h).toBe(6);

    const degraded = detectDegradedProviders(summaries, 80, 2);
    expect(degraded.map((d) => d.providerSlug)).toEqual(['openrouter']);
  });

  it('validates and deduplicates POST /api/v1/report-health', async () => {
    const badRes = await reportHealthPost(
      new Request('https://freebench.org/api/v1/report-health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reports: [{ provider_slug: 'invalid-prov', provider_model_id: 'x', ok: true }],
        }),
      })
    );
    expect(badRes.status).toBe(400);

    const firstRes = await reportHealthPost(
      new Request('https://freebench.org/api/v1/report-health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
        body: JSON.stringify({
          reports: [
            {
              provider_slug: 'groq',
              provider_model_id: 'llama-3.3-70b-versatile',
              ok: true,
              ttft_ms: 145,
            },
          ],
        }),
      })
    );
    expect(firstRes.status).toBe(200);
    expect(await firstRes.json()).toEqual({ ok: true, accepted: 1, deduplicated: 0 });

    const secondRes = await reportHealthPost(
      new Request('https://freebench.org/api/v1/report-health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
        body: JSON.stringify({
          reports: [
            {
              provider_slug: 'groq',
              provider_model_id: 'llama-3.3-70b-versatile',
              ok: true,
              ttft_ms: 145,
            },
          ],
        }),
      })
    );
    expect(secondRes.status).toBe(200);
    expect(await secondRes.json()).toEqual({ ok: true, accepted: 0, deduplicated: 1 });
  });

  it('flushes anonymized --report-health telemetry batch on proxy stop()', async () => {
    const postedBatches: Array<{ reports: Array<{ provider_slug: string; ok: boolean }> }> = [];
    const proxy = createFreeBenchProxyServer({
      models: [
        makeModel({
          canonical_id: 'm1',
          providers: [makeOffering({ provider_slug: 'groq', provider_model_id: 'groq-m1' })],
        }),
      ],
      catalogSource: 'test',
      configuredProviders: ['groq'],
      port: 0,
      refreshIntervalMs: 0,
      reportHealth: true,
      reportHealthUrl: 'https://mock.freebench.local/report-health',
      env: { GROQ_API_KEY: 'g-key' },
      fetchFn: async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === 'https://mock.freebench.local/report-health') {
          postedBatches.push(JSON.parse(String(init?.body ?? '{}')));
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const { baseUrl } = await proxy.start();
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] }),
    });
    expect(res.status).toBe(200);
    await proxy.stop();

    expect(postedBatches.length).toBe(1);
    expect(postedBatches[0]?.reports[0]).toMatchObject({
      provider_slug: 'groq',
      ok: true,
    });
  });
});
