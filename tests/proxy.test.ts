import { describe, expect, it } from 'vitest';
import {
  buildProxyRouteChain,
  CooldownTracker,
  parseCooldownMs,
} from '@/lib/proxy/cooldown';
import { createFreeBenchProxyServer } from '@/lib/proxy/server';
import { buildUpstreamChatRequest, detectConfiguredProviders } from '@/lib/proxy/upstream';
import { buildFallbackStack } from '@/lib/snippets/stack-generator';
import type { LeaderboardModel, ProviderOffering } from '@/lib/supabase/types';

function makeOffering(overrides: Partial<ProviderOffering>): ProviderOffering {
  return {
    provider_slug: 'groq',
    provider_model_id: 'llama-3.3-70b-versatile',
    raw_display_name: null,
    context_window: 131_072,
    supports_tools: true,
    supports_vision: false,
    rpm_limit: '30 RPM',
    rpd_limit: '1K RPD',
    rpm_int: 30,
    rpd_int: 1000,
    tier_type: 'always_free',
    trains_on_data: false,
    requires_credit_card: false,
    signup_url: 'https://console.groq.com/keys',
    zdr_available: true,
    last_checked_at: '2026-11-29T00:00:00Z',
    ...overrides,
  };
}

function makeModel(overrides: Partial<LeaderboardModel>): LeaderboardModel {
  return {
    canonical_id: 'llama-3.3-70b-instruct',
    display_name: 'Llama 3.3 70B',
    family: 'Llama',
    parameter_count: '70B',
    context_window: 131_072,
    supports_tools: true,
    supports_vision: false,
    is_open_weights: true,
    eci_score: 120,
    livebench_global: 55,
    livebench_coding: 58,
    livebench_reasoning: 52,
    livebench_math: 49,
    livebench_if: null,
    livebench_data: null,
    bfcl_overall: 70,
    freebench_score: 72,
    agentic_coding_score: 74,
    benchmark_coverage: 3,
    updated_at: '2026-11-29T00:00:00Z',
    active_provider_count: 1,
    providers: [makeOffering({})],
    ...overrides,
  };
}

describe('local failover proxy', () => {
  it('detects direct API providers (including anonymous Pollinations & Kilo) and excludes harness-only providers', () => {
    const detected = detectConfiguredProviders({
      GROQ_API_KEY: 'gsk-123',
      OPENROUTER_API_KEY: 'or-123',
      OPENCODE_API_KEY: 'opencode-should-not-appear',
      CLOUDFLARE_ACCOUNT_ID: 'cf-acc',
      CLOUDFLARE_API_TOKEN: 'cf-tok',
    });

    expect(detected).toContain('pollinations');
    expect(detected).toContain('kilo');
    expect(detected).toContain('groq');
    expect(detected).toContain('openrouter');
    expect(detected).toContain('cloudflare');
    expect(detected).not.toContain('opencode');
  });

  it('builds provider-specific OpenAI-compatible upstream requests', () => {
    const googleReq = buildUpstreamChatRequest(
      makeOffering({ provider_slug: 'google', provider_model_id: 'gemini-2.5-flash' }),
      { model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] },
      { GOOGLE_AI_API_KEY: 'goog-key' }
    );
    expect(googleReq.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
    );
    expect(googleReq.headers.Authorization).toBe('Bearer goog-key');
    expect(JSON.parse(googleReq.body).model).toBe('gemini-2.5-flash');

    const cfReq = buildUpstreamChatRequest(
      makeOffering({ provider_slug: 'cloudflare', provider_model_id: '@cf/meta/llama-3' }),
      { model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] },
      { CLOUDFLARE_ACCOUNT_ID: 'acct1', CLOUDFLARE_API_TOKEN: 'tok1' }
    );
    expect(cfReq.url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/acct1/ai/v1/chat/completions'
    );

    const orReq = buildUpstreamChatRequest(
      makeOffering({ provider_slug: 'openrouter', provider_model_id: 'deepseek/r1:free' }),
      { model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] },
      { OPENROUTER_API_KEY: 'or-key' }
    );
    expect(orReq.headers['HTTP-Referer']).toBe('https://freebench.org');
    expect(orReq.headers['X-Title']).toBe('FreeBench Proxy');

    const kiloAnonReq = buildUpstreamChatRequest(
      makeOffering({ provider_slug: 'kilo', provider_model_id: 'minimax/minimax-m2.5:free' }),
      { model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] },
      {}
    );
    expect(kiloAnonReq.url).toBe('https://api.kilo.ai/api/gateway/chat/completions');
    expect(kiloAnonReq.headers.Authorization).toBeUndefined();
  });

  it('tracks 429 cooldowns and prioritizes healthy non-cooled routes', () => {
    expect(parseCooldownMs(429, '12')).toBe(12_000);
    expect(parseCooldownMs(429, null, 'Please try again in 15s.')).toBe(15_000);

    let nowMs = 1_000_000;
    const tracker = new CooldownTracker(() => nowMs);
    const models = [
      makeModel({
        canonical_id: 'model-a',
        display_name: 'Model A',
        agentic_coding_score: 80,
        providers: [makeOffering({ provider_slug: 'groq', provider_model_id: 'groq-a' })],
      }),
      makeModel({
        canonical_id: 'model-b',
        display_name: 'Model B',
        agentic_coding_score: 75,
        providers: [makeOffering({ provider_slug: 'cerebras', provider_model_id: 'cer-b' })],
      }),
    ];

    tracker.markFailure('groq', 'groq-a', 429, '30');
    const duringCooldown = buildProxyRouteChain(
      models,
      {
        requestedModel: 'freebench/auto',
        defaultTask: 'agentic-coding',
        configuredProviders: ['groq', 'cerebras'],
      },
      tracker
    );
    expect(duringCooldown.map((r) => r.offering.provider_slug)).toEqual(['cerebras', 'groq']);

    nowMs += 35_000;
    const afterCooldown = buildProxyRouteChain(
      models,
      {
        requestedModel: 'freebench/auto',
        defaultTask: 'agentic-coding',
        configuredProviders: ['groq', 'cerebras'],
      },
      tracker
    );
    expect(afterCooldown.map((r) => r.offering.provider_slug)).toEqual(['groq', 'cerebras']);
  });

  it('fails over on 429, streams SSE, and validates payloads end-to-end', async () => {
    const calls: string[] = [];
    const proxy = createFreeBenchProxyServer({
      models: [
        makeModel({
          canonical_id: 'top-model',
          agentic_coding_score: 85,
          providers: [makeOffering({ provider_slug: 'groq', provider_model_id: 'groq-top' })],
        }),
        makeModel({
          canonical_id: 'backup-model',
          agentic_coding_score: 79,
          providers: [
            makeOffering({ provider_slug: 'cerebras', provider_model_id: 'cerebras-bak' }),
          ],
        }),
      ],
      catalogSource: 'test',
      configuredProviders: ['groq', 'cerebras'],
      port: 0,
      refreshIntervalMs: 0,
      env: { GROQ_API_KEY: 'g-key', CEREBRAS_API_KEY: 'c-key' },
      fetchFn: async (_url, init) => {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as {
          model?: string;
          stream?: boolean;
        };
        calls.push(parsed.model ?? '');
        if (parsed.model === 'groq-top') {
          return new Response('rate limit', {
            status: 429,
            headers: { 'retry-after': '20' },
          });
        }
        if (parsed.stream) {
          const encoder = new TextEncoder();
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n'));
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }
        return new Response(
          JSON.stringify({ id: 'chatcmpl-1', choices: [{ message: { content: 'hello' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const { baseUrl } = await proxy.start();
    try {
      const origin = baseUrl.replace(/\/v1$/, '');
      const modelsRes = await fetch(`${baseUrl}/models`);
      expect(modelsRes.status).toBe(200);
      const modelsJson = (await modelsRes.json()) as { data: Array<{ id: string }> };
      expect(modelsJson.data.some((m) => m.id === 'freebench/auto')).toBe(true);

      const badRes = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'freebench/auto' }),
      });
      expect(badRes.status).toBe(400);

      // First request hits groq 429, fails over to cerebras
      const okRes = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/auto',
          messages: [{ role: 'user', content: 'hi' }],
        }),
      });
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('x-freebench-provider')).toBe('cerebras');
      expect(okRes.headers.get('x-freebench-failovers')).toBe('1');
      expect(calls).toEqual(['groq-top', 'cerebras-bak']);

      // Streaming request skips cooled-down groq directly to cerebras
      const streamRes = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/auto',
          stream: true,
          messages: [{ role: 'user', content: 'stream' }],
        }),
      });
      expect(streamRes.status).toBe(200);
      expect(streamRes.headers.get('x-freebench-provider')).toBe('cerebras');
      expect(streamRes.headers.get('x-freebench-failovers')).toBe('0');
      const streamText = await streamRes.text();
      expect(streamText).toContain('data: [DONE]');

      const healthRes = await fetch(`${origin}/health`);
      expect(healthRes.status).toBe(200);
      const health = (await healthRes.json()) as {
        stats: { succeededRequests: number; failovers: number };
      };
      expect(health.stats.succeededRequests).toBe(2);
      expect(health.stats.failovers).toBe(1);
    } finally {
      await proxy.stop();
    }
  });

  it('includes Local Proxy tab in buildFallbackStack and excludes harness-only providers from direct API configs', () => {
    const stack = buildFallbackStack(
      [
        makeModel({
          providers: [
            makeOffering({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile' }),
            makeOffering({ provider_slug: 'kilo', provider_model_id: 'kilo/free-model' }),
            makeOffering({ provider_slug: 'opencode', provider_model_id: 'opencode/free-model' }),
          ],
        }),
      ],
      {
        ownedProviders: ['groq', 'kilo', 'opencode'],
        task: 'agentic',
        alwaysFreeOnly: true,
        directApiOnly: false,
        zeroTrainingOnly: true,
        minContext: 32_768,
      }
    );
    const proxyCfg = stack.configs.find((c) => c.id === 'freebench-proxy');
    expect(proxyCfg).toBeDefined();
    expect(proxyCfg?.code).toContain('bin/freebench.ts proxy');
    expect(proxyCfg?.code).toContain('--task=agentic-coding');
    expect(proxyCfg?.code).toContain('--always-free');
    expect(proxyCfg?.code).toContain('--zero-training');
    expect(proxyCfg?.code).toContain('kilo');
    expect(proxyCfg?.code).not.toContain('opencode');

    const litellmCfg = stack.configs.find((c) => c.id === 'litellm')?.code ?? '';
    expect(litellmCfg).toContain('kilo/free-model');
    expect(litellmCfg).not.toContain('opencode/free-model');

    const tsCfg = stack.configs.find((c) => c.id === 'openrouter-ts')?.code ?? '';
    expect(tsCfg).toContain('kilo/free-model');
    expect(tsCfg).not.toContain('opencode/free-model');
  });
});
