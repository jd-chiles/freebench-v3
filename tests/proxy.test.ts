import { describe, expect, it } from 'vitest';
import {
  anthropicToOpenAiRequest,
  openAiToAnthropicResponse,
} from '@/lib/proxy/anthropic';
import {
  buildProxyRouteChain,
  CooldownTracker,
  parseCooldownMs,
} from '@/lib/proxy/cooldown';
import { createFreeBenchProxyServer } from '@/lib/proxy/server';
import { buildUpstreamChatRequest, detectConfiguredProviders } from '@/lib/proxy/upstream';
import { buildFallbackStack } from '@/lib/snippets/stack-generator';
import { GUIDES } from '@/app/guides/content';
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
    tpm_int: 100_000,
    tpd_int: 1_000_000,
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
  it('documents provider discovery and avoids pinning Hermes to one upstream', () => {
    const hermes = GUIDES.find((guide) => guide.slug === 'hermes');
    expect(hermes).toBeDefined();
    const setup = hermes!.steps.find((step) => step.title.includes('preview'))!;
    expect(setup.command).toContain('--always-free --dry-run');
    expect(setup.command).not.toContain('--provider=');
    expect(setup.detail).toContain('detects configured providers');
    expect(hermes!.steps.find((step) => step.title.includes('Start the local'))?.command)
      .toBe('npm run proxy -- --tools --always-free');
    expect(hermes!.steps.find((step) => step.title.includes('real file read'))?.command)
      .toContain('127.0.0.1:4141/v1');
  });

  it('bounds a request with the configured total deadline', async () => {
    let upstreamCalls = 0;
    const proxy = createFreeBenchProxyServer({
      models: [makeModel({ providers: [makeOffering({ provider_model_id: 'slow-route' })] })],
      catalogSource: 'test',
      configuredProviders: ['groq'],
      port: 0,
      refreshIntervalMs: 0,
      requestTimeoutMs: 10_000,
      maxTotalRequestMs: 2_000,
      env: { GROQ_API_KEY: 'mock' },
      fetchFn: async (_url, init) => {
        upstreamCalls += 1;
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        });
      },
    });
    const { baseUrl } = await proxy.start();
    const startedAt = Date.now();
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'freebench/auto', messages: [{ role: 'user', content: 'hello' }] }),
      });
      expect(response.status).toBe(502);
      expect(upstreamCalls).toBe(1);
      expect(Date.now() - startedAt).toBeLessThan(3_500);
    } finally {
      await proxy.stop();
    }
  });

  it('detects only documented keyless direct providers and excludes harness-only providers', () => {
    const detected = detectConfiguredProviders({
      GROQ_API_KEY: 'gsk-123',
      OPENROUTER_API_KEY: 'or-123',
      OPENCODE_API_KEY: 'opencode-should-not-appear',
      CLOUDFLARE_ACCOUNT_ID: 'cf-acc',
      CLOUDFLARE_API_TOKEN: 'cf-tok',
    });

    expect(detected).toContain('kilo');
    expect(detected).toContain('ovhcloud');
    expect(detected).toContain('groq');
    expect(detected).toContain('openrouter');
    expect(detected).toContain('cloudflare');
    expect(detected).not.toContain('pollinations');
    expect(detected).not.toContain('opencode');

    expect(detectConfiguredProviders({ POLLINATIONS_API_KEY: 'polli-key' })).toContain('pollinations');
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

    const ovhAnonReq = buildUpstreamChatRequest(
      makeOffering({
        provider_slug: 'ovhcloud',
        provider_model_id: 'Mistral-Small-3.2-24B-Instruct-2506',
      }),
      { model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] },
      {}
    );
    expect(ovhAnonReq.url).toBe('https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions');
    expect(ovhAnonReq.headers.Authorization).toBeUndefined();

    expect(() =>
      buildUpstreamChatRequest(
        makeOffering({ provider_slug: 'pollinations', provider_model_id: 'openai-fast' }),
        { model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] },
        {}
      )
    ).toThrow('Missing POLLINATIONS_API_KEY');
    const pollinationsReq = buildUpstreamChatRequest(
      makeOffering({ provider_slug: 'pollinations', provider_model_id: 'openai-fast' }),
      { model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] },
      { POLLINATIONS_API_KEY: 'polli-key' }
    );
    expect(pollinationsReq.url).toBe('https://gen.pollinations.ai/v1/chat/completions');
    expect(pollinationsReq.headers.Authorization).toBe('Bearer polli-key');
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
    expect(afterCooldown.every((r) => r.remainingCooldownMs === 0)).toBe(true);
    expect(afterCooldown.map((r) => r.offering.provider_slug).sort()).toEqual(['cerebras', 'groq']);

    // Once the half-open probe succeeds, groq regains #1 priority
    tracker.markSuccess('groq', 'groq-a', 120);
    const afterRecovery = buildProxyRouteChain(
      models,
      {
        requestedModel: 'freebench/auto',
        defaultTask: 'agentic-coding',
        configuredProviders: ['groq', 'cerebras'],
      },
      tracker
    );
    expect(afterRecovery.map((r) => r.offering.provider_slug)).toEqual(['groq', 'cerebras']);
  });

  it('fails over on 429, streams SSE, and validates payloads end-to-end', async () => {
    const calls: string[] = [];
    const proxy = createFreeBenchProxyServer({
      models: [
        makeModel({
          canonical_id: 'top-model',
          freebench_score: 85,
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
    expect(proxyCfg?.code).toContain('npx freebench proxy');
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

  it('translates Anthropic /v1/messages requests and responses including tool_use/tool_result', () => {
    const openAiReq = anthropicToOpenAiRequest({
      model: 'freebench/agentic-coding',
      system: [{ type: 'text', text: 'Be concise.' }],
      max_tokens: 1024,
      tools: [
        {
          name: 'read_file',
          description: 'Reads a file',
          input_schema: { type: 'object', properties: { path: { type: 'string' } } },
        },
      ],
      tool_choice: { type: 'any' },
      messages: [
        { role: 'user', content: 'Check package.json' },
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'toolu_1', name: 'read_file', input: { path: 'package.json' } }],
        },
        {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '{"name":"freebench"}' }],
        },
      ],
    });

    expect(openAiReq.model).toBe('freebench/agentic-coding');
    expect(openAiReq.tool_choice).toBe('required');
    const msgs = openAiReq.messages as Array<Record<string, unknown>>;
    expect(msgs[0]).toEqual({ role: 'system', content: 'Be concise.' });
    expect(msgs[2]?.role).toBe('assistant');
    expect((msgs[2]?.tool_calls as Array<Record<string, unknown>>)[0]?.id).toBe('toolu_1');
    expect(msgs[3]).toEqual({
      role: 'tool',
      tool_call_id: 'toolu_1',
      content: '{"name":"freebench"}',
    });

    const anthropicRes = openAiToAnthropicResponse(
      {
        id: 'chatcmpl_1',
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              content: 'Running tool',
              tool_calls: [
                {
                  id: 'call_abc',
                  type: 'function',
                  function: { name: 'read_file', arguments: '{"path":"README.md"}' },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 120, completion_tokens: 30 },
      },
      'freebench/agentic-coding'
    );

    expect(anthropicRes.type).toBe('message');
    expect(anthropicRes.stop_reason).toBe('tool_use');
    expect(anthropicRes.usage).toEqual({ input_tokens: 120, output_tokens: 30 });
    expect(anthropicRes.content).toEqual([
      { type: 'text', text: 'Running tool' },
      { type: 'tool_use', id: 'call_abc', name: 'read_file', input: { path: 'README.md' } },
    ]);

    const reasoningFallback = openAiToAnthropicResponse(
      {
        id: 'chatcmpl_reason',
        choices: [
          {
            finish_reason: 'length',
            message: { content: '', reasoning_content: 'Step-by-step reasoning output' },
          },
        ],
      },
      'freebench/auto'
    );
    expect(reasoningFallback.stop_reason).toBe('max_tokens');
    expect(reasoningFallback.content).toEqual([
      { type: 'text', text: 'Step-by-step reasoning output' },
    ]);
  });

  it('demotes offerings with elevated crowdsourced 429 reports in buildProxyRouteChain', () => {
    const tracker = new CooldownTracker(() => 1_000_000);
    const models = [
      makeModel({
        providers: [
          makeOffering({
            provider_slug: 'groq',
            provider_model_id: 'noisy-429-route',
            uptime_7d: 100,
            ttft_ms: 100,
            rate_limit_reports_24h: 5,
          }),
          makeOffering({
            provider_slug: 'cerebras',
            provider_model_id: 'healthy-route',
            uptime_7d: 99,
            ttft_ms: 150,
            rate_limit_reports_24h: 0,
          }),
        ],
      }),
    ];

    const chain = buildProxyRouteChain(
      models,
      {
        defaultTask: 'agentic-coding',
        configuredProviders: ['groq', 'cerebras'],
      },
      tracker
    );
    expect(chain[0]?.offering.provider_slug).toBe('cerebras');
  });

  it('serves Anthropic /v1/messages (JSON + SSE), /ui dashboard, and opt-in --report-429 telemetry', async () => {
    const reported429: Array<{ provider_slug: string; provider_model_id: string }> = [];
    let callCount = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://mock.freebench.local/report-429') {
        reported429.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      callCount += 1;
      if (callCount === 1) {
        return new Response('Rate limited', { status: 429, headers: { 'retry-after': '15' } });
      }

      const reqBody = JSON.parse(String(init?.body ?? '{}')) as { stream?: boolean };
      if (reqBody.stream) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"id":"cmpl-1","choices":[{"delta":{"reasoning_content":"Thinking..."}}]}\n\n'
              )
            );
            controller.enqueue(
              encoder.encode(
                'data: {"id":"cmpl-1","choices":[{"delta":{"content":"Hello "}}]}\n\n'
              )
            );
            controller.enqueue(
              encoder.encode(
                'data: {"id":"cmpl-1","choices":[{"delta":{"content":"Claude Code"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":4}}\n\n'
              )
            );
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        });
      }

      return new Response(
        JSON.stringify({
          id: 'cmpl-json',
          choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Pong' } }],
          usage: { prompt_tokens: 100, completion_tokens: 20 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const proxy = createFreeBenchProxyServer({
      models: [
        makeModel({
          providers: [
            makeOffering({
              provider_slug: 'groq',
              provider_model_id: 'groq-primary',
              uptime_7d: 100,
              ttft_ms: 50,
            }),
            makeOffering({
              provider_slug: 'cerebras',
              provider_model_id: 'cerebras-backup',
              uptime_7d: 99,
              ttft_ms: 200,
            }),
          ],
        }),
      ],
      catalogSource: 'test',
      configuredProviders: ['groq', 'cerebras'],
      port: 0,
      report429: true,
      report429Url: 'https://mock.freebench.local/report-429',
      env: { GROQ_API_KEY: 'gsk-1', CEREBRAS_API_KEY: 'csk-1' },
      fetchFn: mockFetch,
    });

    const info = await proxy.start();
    try {
      const rootBase = info.baseUrl.replace(/\/v1$/, '');

      // 1. Non-streaming /v1/messages with 429 failover + report429
      const msgRes = await fetch(`${rootBase}/v1/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/auto',
          max_tokens: 128,
          messages: [{ role: 'user', content: 'Ping' }],
        }),
      });
      expect(msgRes.status).toBe(200);
      expect(msgRes.headers.get('x-freebench-provider')).toBe('cerebras');
      expect(msgRes.headers.get('x-freebench-failovers')).toBe('1');
      const msgJson = (await msgRes.json()) as { content: Array<{ text?: string }>; stop_reason: string };
      expect(msgJson.stop_reason).toBe('end_turn');
      expect(msgJson.content[0]?.text).toBe('Pong');
      expect(reported429).toEqual([
        { provider_slug: 'groq', provider_model_id: 'groq-primary' },
      ]);

      // 2. Streaming /v1/messages SSE
      const sseRes = await fetch(`${rootBase}/v1/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/auto',
          stream: true,
          messages: [{ role: 'user', content: 'Stream' }],
        }),
      });
      expect(sseRes.status).toBe(200);
      const sseText = await sseRes.text();
      expect(sseText).toContain('event: message_start');
      expect(sseText).toContain('event: content_block_delta');
      expect(sseText).toContain('thinking_delta');
      expect(sseText).toContain('Thinking...');
      expect(sseText).toContain('Claude Code');
      expect(sseText).toContain('event: message_stop');

      // 3. /ui dashboard & /health telemetry
      const uiRes = await fetch(`${rootBase}/ui`);
      expect(uiRes.status).toBe(200);
      expect(await uiRes.text()).toContain('FreeBench Auto-Router');

      const healthRes = await fetch(`${rootBase}/health`);
      const health = (await healthRes.json()) as {
        report_429_enabled: boolean;
        top_routes: Array<unknown>;
        stats: {
          promptTokens: number;
          completionTokens: number;
          estimatedSavedUsd: number;
          recentEvents: Array<unknown>;
        };
      };
      expect(health.report_429_enabled).toBe(true);
      expect(health.top_routes.length).toBeGreaterThan(0);
      expect(health.stats.promptTokens).toBe(110);
      expect(health.stats.completionTokens).toBe(24);
      expect(health.stats.estimatedSavedUsd).toBeGreaterThan(0);
      expect(health.stats.recentEvents.length).toBe(2);
    } finally {
      await proxy.stop();
    }
  });

  it('demotes severely slow endpoints (ttft_ms >= 15000) below responsive offerings in route chain', () => {
    const chain = buildProxyRouteChain(
      [
        makeModel({
          canonical_id: 'kimi-k3.1-pro',
          freebench_score: 88,
          providers: [
            makeOffering({
              provider_slug: 'nvidia',
              provider_model_id: 'moonshotai/kimi-k3.1-pro',
              ttft_ms: 68_000,
              last_probe_ok: true,
            }),
            makeOffering({
              provider_slug: 'groq',
              provider_model_id: 'moonshotai/kimi-k3.1-pro',
              ttft_ms: 900,
              last_probe_ok: true,
            }),
          ],
        }),
      ],
      {
        configuredProviders: ['nvidia', 'groq'],
        defaultTask: 'agentic',
        requestedModel: 'freebench/kimi-k3.1-pro',
      },
      new CooldownTracker()
    );

    expect(chain.map((c) => c.offering.provider_slug)).toEqual(['groq', 'nvidia']);
  });
});
describe('Hermes tool loop', () => {
  const tools = [{ type: 'function', function: { name: 'lookup', parameters: { type: 'object' } } }];
  const call = { id: 'call_1', type: 'function', function: { name: 'lookup', arguments: '{}' } };
  const messages = [{ role: 'user', content: 'look up the current value' }];
  const json = (message: object) => Response.json({ choices: [{ message }] });
  const sse = (data: string) => new Response(data, { headers: { 'Content-Type': 'text/event-stream' } });

  it.each(['empty', 'broken arguments', 'error event', 'empty stream', 'wrong format', 'no providers'])(
    'handles %s without leaking a failed attempt to the agent', async scenario => {
      const stream = ['error event', 'empty stream', 'wrong format'].includes(scenario);
      const requests: Record<string, unknown>[] = [];
      const proxy = createFreeBenchProxyServer({
        models: ['groq', 'cerebras'].map((slug, i) => makeModel({
          canonical_id: slug, agentic_coding_score: 90 - i,
          providers: [makeOffering({ provider_slug: slug as ProviderOffering['provider_slug'], provider_model_id: slug })],
        })),
        catalogSource: 'test', port: 0, refreshIntervalMs: 0,
        configuredProviders: scenario === 'no providers' ? [] : ['groq', 'cerebras'],
        env: { GROQ_API_KEY: 'mock', CEREBRAS_API_KEY: 'mock' },
        fetchFn: async (_, init) => {
          requests.push(JSON.parse(String(init?.body)));
          if (requests.length === 1) {
            if (scenario === 'error event') return sse('data: {"choices":[{"delta":{"role":"assistant"}}]}\r\n\r\ndata: {"error":{"message":"busy"}}\r\n\r\n');
            if (scenario === 'empty stream') return sse('data: [DONE]\n\n');
            if (scenario === 'broken arguments') return json({ tool_calls: [{ ...call, function: { name: 'lookup', arguments: '{' } }] });
            return json({ content: null });
          }
          if (requests.length > 2) return json({ content: '42' });
          if (!stream) return json({ tool_calls: [call] });
          return sse('data: {"choices":[{"delta":{"role":"assistant"}}]}\n\ndata: ' +
            JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, ...call }] } }] }) + '\n\ndata: [DONE]\n\n');
        },
      });
      const { baseUrl } = await proxy.start();
      const post = (body: object) => fetch(baseUrl + '/chat/completions', {
        method: 'POST', body: JSON.stringify({ model: 'freebench/auto', tools, ...body }),
      });
      try {
        const first = await post({ messages, stream });
        if (scenario === 'no providers') {
          expect(requests).toHaveLength(0);
          expect(first.status).toBe(503);
          return;
        }
        const answer = await first.text();
        expect(first.status).toBe(200);
        expect(first.headers.get('x-freebench-failovers')).toBe('1');
        expect(answer).toContain('call_1');
        expect(answer).not.toContain('busy');
        if (stream) {
          expect(answer).toContain('"role":"assistant"');
          expect(answer).toContain('[DONE]');
        }
        const history = [...messages, { role: 'assistant', content: null, tool_calls: [call] },
          { role: 'tool', tool_call_id: call.id, content: '42' }];
        expect(await (await post({ messages: history })).text()).toContain('42');
        expect(requests[2]).toMatchObject({ messages: history, tools });
      } finally {
        await proxy.stop();
      }
    }
  );
});
