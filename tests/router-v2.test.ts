import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { reportingClient } from './reporting-client';

vi.mock('@/lib/supabase/client', () => ({ getSupabaseAnonClient: () => reportingClient }));
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => reportingClient }));
import { GET as routeGetHandler, POST as routePostHandler } from '@/app/api/v1/route/route';
import { POST as report429PostHandler } from '@/app/api/v1/report-429/route';
import { filterApiModels, selectBestRoute, selectDynamicRoute } from '@/lib/api/router';
import { anthropicToOpenAiRequest } from '@/lib/proxy/anthropic';
import { KeyPoolAndQuotaTracker, parseResetDurationMs } from '@/lib/proxy/quota';
import { createFreeBenchProxyServer } from '@/lib/proxy/server';
import { getProviderApiKeys } from '@/lib/proxy/upstream';
import { getProvidersConfig } from '@/lib/providers/types';
import { buildFallbackStack } from '@/lib/snippets/stack-generator';
import {
  ReliabilityEngine,
  analyzePrompt,
  estimateRequestTokens,
  planCascade,
} from '@/lib/router';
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
    last_probe_ok: true,
    ttft_ms: 450,
    tokens_per_sec: 140,
    uptime_7d: 99.2,
    rate_limit_reports_24h: 0,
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

describe('Gen 2 Auto Router', () => {
  it('excludes paid-only API offerings from recurring-free route filters', () => {
    const paidModel = makeModel({
      providers: [makeOffering({ provider_slug: 'mistral', tier_type: 'paid_only' })],
    });

    expect(filterApiModels([paidModel], new URLSearchParams('always_free=1'))).toEqual([]);
    expect(filterApiModels([paidModel], new URLSearchParams()).map((model) => model.canonical_id))
      .toEqual([paidModel.canonical_id]);
  });

  it('excludes trial-credit providers from always-free route filters', () => {
    const trialModel = makeModel({
      providers: [makeOffering({ provider_slug: 'ovhcloud', tier_type: 'trial_credit' })],
    });

    expect(filterApiModels([trialModel], new URLSearchParams('always_free=1'))).toEqual([]);
    expect(filterApiModels([trialModel], new URLSearchParams()).map((model) => model.canonical_id))
      .toEqual([trialModel.canonical_id]);
  });

  it('routes recurring-free by default and admits trial credit only by explicit opt-in', () => {
    const trialModel = makeModel({
      providers: [makeOffering({ provider_slug: 'ovhcloud', tier_type: 'trial_credit' })],
    });
    const request = { messages: [{ role: 'user' as const, content: 'Summarize this note.' }] };

    expect(selectBestRoute([trialModel], new URLSearchParams('provider=ovhcloud')).recommended)
      .toBeNull();
    expect(selectBestRoute(
      [trialModel],
      new URLSearchParams('provider=ovhcloud&include_trial_credit=1')
    ).recommended).toMatchObject({ provider_slug: 'ovhcloud' });
    expect(selectDynamicRoute([trialModel], request).recommended).toBeNull();
    expect(selectDynamicRoute([trialModel], { ...request, include_trial_credit: true }).recommended)
      .toMatchObject({ provider_slug: 'ovhcloud' });
    expect(selectDynamicRoute([trialModel], { ...request, always_free: false }).recommended)
      .toMatchObject({ provider_slug: 'ovhcloud' });
  });

  it('keeps provider-diverse candidates beyond the six-route planning default', () => {
    const providers = Object.entries(getProvidersConfig())
      .filter(([, config]) => config.access_mode === 'direct_api')
      .slice(0, 9)
      .map(([slug]) => slug as ProviderOffering['provider_slug']);
    const models = providers.map((slug, index) => makeModel({
      canonical_id: `pool-model-${index}`,
      providers: [makeOffering({ provider_slug: slug, provider_model_id: `route-${index}` })],
    }));
    const plan = planCascade(
      models,
      analyzePrompt({ messages: [{ role: 'user', content: 'Write a coding agent plan' }] }),
      { configuredProviders: providers, maxCandidates: 40 },
      new ReliabilityEngine()
    );

    expect(plan.candidates.length).toBeGreaterThan(6);
    expect(new Set(plan.candidates.map((candidate) => candidate.offering.provider_slug)).size)
      .toBeGreaterThan(6);
  });

  it('requires verified context capacity for an explicit minimum', () => {
    const unknown = makeModel({
      canonical_id: 'unknown-context',
      context_window: null,
      providers: [makeOffering({ context_window: null })],
    });
    const sufficient = makeModel({
      canonical_id: 'verified-context',
      providers: [makeOffering({ provider_model_id: 'verified-route', context_window: 64_000 })],
    });
    const request = { messages: [{ role: 'user', content: 'Summarize these notes.' }] };

    expect(selectDynamicRoute([unknown], request).recommended).not.toBeNull();
    expect(selectDynamicRoute([unknown], { ...request, min_context: 64_000 }).recommended).toBeNull();
    expect(selectDynamicRoute([unknown, sufficient], { ...request, min_context: 64_000 }).recommended)
      .toMatchObject({ provider_model_id: 'verified-route' });
    expect(selectBestRoute([unknown], new URLSearchParams('min_context=64000')).recommended)
      .toBeNull();
    const insufficient = makeModel({
      providers: [makeOffering({ context_window: 32_000 })],
    });
    expect(filterApiModels([unknown, insufficient, sufficient], new URLSearchParams('min_context=64000'))
      .map(({ canonical_id }) => canonical_id)).toEqual(['verified-context']);
  });

  it('classifies trivial, coding, math, vision, and tool prompts accurately', () => {
    const trivial = analyzePrompt({
      messages: [{ role: 'user', content: 'hey!' }],
    });
    expect(trivial.task).toBe('general-chat');
    expect(trivial.complexity).toBe('trivial');

    const math = analyzePrompt({
      messages: [
        {
          role: 'user',
          content:
            'Prove using induction and compute $$\\int_0^\\infty e^{-x^2} dx$$ and \\frac{1}{n^2} convergence.',
        },
      ],
    });
    expect(math.task).toBe('math');
    expect(['complex', 'frontier']).toContain(math.complexity);

    const vision = analyzePrompt({
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'What is in this screenshot?' },
            { type: 'image_url', image_url: { url: 'https://example.com/a.png' } },
          ],
        },
      ],
    });
    expect(vision.task).toBe('vision');
    expect(vision.requiresVision).toBe(true);

    const agentic = analyzePrompt({
      messages: [
        {
          role: 'user',
          content:
            'Refactor lib/proxy/server.ts to fix the TypeError in ```ts\nasync function run() {}\n``` and write unit tests.',
        },
      ],
      tools: [{ type: 'function', function: { name: 'edit_file', parameters: {} } }],
    });
    expect(agentic.task).toBe('agentic-coding');
    expect(agentic.requiresTools).toBe(true);
    expect(['complex', 'frontier']).toContain(agentic.complexity);
  });

  it('hard-prunes dead (<1% uptime) models even if they rank #1 on benchmarks', () => {
    const deadKing = makeModel({
      canonical_id: 'dead-frontier-99',
      display_name: 'Dead Frontier 99',
      family: 'deadfam',
      freebench_score: 99,
      agentic_coding_score: 99,
      providers: [
        makeOffering({
          provider_slug: 'openrouter',
          provider_model_id: 'dead/frontier:free',
          uptime_7d: 0.4, // <1% working!
          last_probe_ok: false,
        }),
      ],
    });

    const healthyRunnerUp = makeModel({
      canonical_id: 'deepseek-r1',
      display_name: 'DeepSeek R1',
      family: 'deepseek',
      freebench_score: 88,
      agentic_coding_score: 87,
      providers: [
        makeOffering({
          provider_slug: 'nvidia',
          provider_model_id: 'deepseek-ai/deepseek-r1',
          uptime_7d: 96.5,
          last_probe_ok: true,
        }),
      ],
    });

    const reliability = new ReliabilityEngine();
    const analysis = analyzePrompt({
      messages: [{ role: 'user', content: 'Refactor src/router.ts and debug this TypeError.' }],
    });

    const plan = planCascade(
      [deadKing, healthyRunnerUp],
      analysis,
      { configuredProviders: ['openrouter', 'nvidia'] },
      reliability
    );

    expect(plan.prunedCount).toBe(1);
    expect(plan.candidates.length).toBe(1);
    expect(plan.candidates[0]!.canonicalId).toBe('deepseek-r1');
    expect(plan.candidates.some((c) => c.canonicalId === 'dead-frontier-99')).toBe(false);
  });

  it('quarantines endpoints whose live rolling success rate drops below 20% and isolates per-model 429s', () => {
    const now = 1_000_000;
    const engine = new ReliabilityEngine({}, () => now);

    // 5 failures in a row on openrouter:flaky-model:free
    for (let i = 0; i < 5; i += 1) {
      engine.recordFailure('openrouter', 'flaky-model:free', 429, null, 'model rate limit exceeded');
    }

    const flakyStatus = engine.getEndpointStatus('openrouter', 'flaky-model:free');
    expect(flakyStatus.state).toBe('OPEN');
    expect(flakyStatus.successRate).toBe(0);

    // Another model on OpenRouter should NOT be killed by a per-model 429
    const siblingStatus = engine.getEndpointStatus('openrouter', 'healthy-model:free');
    expect(siblingStatus.state).toBe('CLOSED');
  });

  it('interleaves distinct providers and model families in cascade hops', () => {
    const models: LeaderboardModel[] = [
      makeModel({
        canonical_id: 'qwen-3-coder',
        display_name: 'Qwen 3 Coder',
        family: 'qwen',
        agentic_coding_score: 91,
        providers: [
          makeOffering({ provider_slug: 'openrouter', provider_model_id: 'qwen/qwen3-coder:free' }),
          makeOffering({ provider_slug: 'kilo', provider_model_id: 'qwen/qwen3-coder:free' }),
        ],
      }),
      makeModel({
        canonical_id: 'deepseek-v3',
        display_name: 'DeepSeek V3',
        family: 'deepseek',
        agentic_coding_score: 89,
        providers: [
          makeOffering({ provider_slug: 'nvidia', provider_model_id: 'deepseek-ai/deepseek-v3' }),
        ],
      }),
      makeModel({
        canonical_id: 'llama-3.3-70b',
        display_name: 'Llama 3.3 70B',
        family: 'llama',
        agentic_coding_score: 76,
        providers: [
          makeOffering({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile', rpd_int: 14400 }),
        ],
      }),
    ];

    const reliability = new ReliabilityEngine();
    const analysis = analyzePrompt({
      messages: [
        {
          role: 'user',
          content:
            'Overhaul lib/proxy/server.ts, migrate the schema, and write integration tests for ```ts\nexport async function handler() {}\n```',
        },
      ],
      tools: [{ type: 'function', function: { name: 'write_file', parameters: {} } }],
    });

    const plan = planCascade(
      models,
      analysis,
      { configuredProviders: ['openrouter', 'kilo', 'nvidia', 'groq'] },
      reliability
    );

    expect(plan.candidates.length).toBeGreaterThanOrEqual(3);
    // Hop 0 and Hop 1 must be distinct providers AND distinct model families
    expect(plan.candidates[0]!.offering.provider_slug).not.toBe(
      plan.candidates[1]!.offering.provider_slug
    );
    expect(plan.candidates[0]!.family).not.toBe(plan.candidates[1]!.family);
  });

  it('plans and executes 2-stage cross-family verify-cascade on freebench/verified', async () => {
    const models: LeaderboardModel[] = [
      makeModel({
        canonical_id: 'qwen-3-coder',
        display_name: 'Qwen 3 Coder',
        family: 'qwen',
        freebench_score: 92,
        agentic_coding_score: 94,
        providers: [
          makeOffering({ provider_slug: 'nvidia', provider_model_id: 'qwen/qwen3-coder', ttft_ms: 900 }),
        ],
      }),
      makeModel({
        canonical_id: 'llama-3.3-70b',
        display_name: 'Llama 3.3 70B',
        family: 'llama',
        freebench_score: 78,
        agentic_coding_score: 79,
        providers: [
          makeOffering({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile', ttft_ms: 120 }),
        ],
      }),
    ];

    const calledModels: string[] = [];
    const proxy = createFreeBenchProxyServer({
      models,
      catalogSource: 'test',
      configuredProviders: ['nvidia', 'groq'],
      port: 0,
      refreshIntervalMs: 0,
      env: { NVIDIA_API_KEY: 'n-key', GROQ_API_KEY: 'g-key' },
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
        calledModels.push(body.model ?? '');
        const content =
          body.model === 'llama-3.3-70b-versatile' ? 'Initial draft answer' : 'Verified final answer';
        return new Response(
          JSON.stringify({ id: 'cmpl-v', choices: [{ message: { role: 'assistant', content } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const { baseUrl } = await proxy.start();
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/verified',
          messages: [{ role: 'user', content: 'Design a lock-free ring buffer in Rust.' }],
        }),
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('x-freebench-cascade-strategy')).toBe('verify-cascade');
      expect(calledModels).toEqual(['llama-3.3-70b-versatile', 'qwen/qwen3-coder']);
      const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
      expect(json.choices[0]?.message.content).toBe('Verified final answer');
    } finally {
      await proxy.stop();
    }
  });

  it('counts failed verification and fallback calls against one upstream attempt budget', async () => {
    const models: LeaderboardModel[] = [
      makeModel({
        canonical_id: 'qwen-3-coder',
        family: 'qwen',
        freebench_score: 92,
        agentic_coding_score: 94,
        providers: [makeOffering({ provider_slug: 'nvidia', provider_model_id: 'qwen/qwen3-coder' })],
      }),
      makeModel({
        canonical_id: 'llama-3.3-70b',
        family: 'llama',
        freebench_score: 78,
        agentic_coding_score: 79,
        providers: [makeOffering({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile' })],
      }),
    ];
    const calledModels: string[] = [];
    const proxy = createFreeBenchProxyServer({
      models,
      catalogSource: 'test',
      configuredProviders: ['nvidia', 'groq'],
      port: 0,
      refreshIntervalMs: 0,
      maxFailovers: 3,
      env: { NVIDIA_API_KEY: 'n-key', GROQ_API_KEY: 'g-key' },
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string; messages?: unknown[] };
        calledModels.push(body.model ?? '');
        if (calledModels.length === 2) return new Response('verification unavailable', { status: 503 });
        const content = calledModels.length === 1 ? 'Initial draft answer' : 'Fallback answer';
        return new Response(
          JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const { baseUrl } = await proxy.start();
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/verified',
          messages: [{ role: 'user', content: 'Design a lock-free ring buffer in Rust.' }],
        }),
      });
      expect(res.status).toBe(200);
      expect(calledModels).toHaveLength(3);
      expect(calledModels[0]).toBe('llama-3.3-70b-versatile');
      expect(calledModels[1]).toBe('qwen/qwen3-coder');
      expect(calledModels[2]).toBeTruthy();
      const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
      expect(json.choices[0]?.message.content).toBe('Fallback answer');
    } finally {
      await proxy.stop();
    }
  });

  it('preserves an observed 429 when the request budget prevents key rotation', async () => {
    let upstreamCalls = 0;
    const proxy = createFreeBenchProxyServer({
      models: [makeModel({ providers: [makeOffering({ provider_slug: 'groq', provider_model_id: 'groq-m1' })] })],
      catalogSource: 'test',
      configuredProviders: ['groq'],
      port: 0,
      refreshIntervalMs: 0,
      maxFailovers: 1,
      env: { GROQ_API_KEY_1: 'first', GROQ_API_KEY_2: 'second' },
      fetchFn: async () => {
        upstreamCalls += 1;
        return new Response('rate limited', { status: 429 });
      },
    });

    const { baseUrl } = await proxy.start();
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/auto',
          messages: [{ role: 'user', content: 'hello' }],
        }),
      });
      expect(res.status).toBe(429);
      expect(upstreamCalls).toBe(1);
      const payload = (await res.json()) as { error: { attempts: Array<{ status: number }> } };
      expect(payload.error.attempts.map((attempt) => attempt.status)).toEqual([429]);
    } finally {
      await proxy.stop();
    }
  });

  it('supports hedged-fast racing and selectDynamicRoute prompt-aware API selection', () => {
    const dead = makeModel({
      canonical_id: 'dead-model',
      family: 'dead',
      freebench_score: 99,
      providers: [
        makeOffering({ provider_slug: 'openrouter', provider_model_id: 'dead/m:free', uptime_7d: 0.2, last_probe_ok: false }),
      ],
    });
    const fast = makeModel({
      canonical_id: 'llama-3.3-70b',
      family: 'llama',
      freebench_score: 80,
      providers: [
        makeOffering({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile', ttft_ms: 90 }),
      ],
    });
    const backup = makeModel({
      canonical_id: 'deepseek-v3',
      family: 'deepseek',
      freebench_score: 85,
      providers: [
        makeOffering({ provider_slug: 'cerebras', provider_model_id: 'deepseek-v3', ttft_ms: 140 }),
      ],
    });

    const plan = planCascade(
      [dead, fast, backup],
      analyzePrompt({ messages: [{ role: 'user', content: 'Summarize this.' }] }),
      { requestedModel: 'freebench/fast', configuredProviders: ['openrouter', 'groq', 'cerebras'] },
      new ReliabilityEngine()
    );
    expect(plan.strategy).toBe('hedged-fast');
    expect(plan.hedgeDelayMs).toBe(800);
    expect(plan.prunedCount).toBe(1);

    const dynamic = selectDynamicRoute([dead, fast, backup], {
      messages: [{ role: 'user', content: 'Prove convergence of sum 1/n^2' }],
      providers: ['openrouter', 'groq', 'cerebras'],
    });
    expect(dynamic.recommended).not.toBeNull();
    expect(dynamic.recommended?.canonical_id).not.toBe('dead-model');
    expect(dynamic.analysis?.task).toBe('math');
    expect(dynamic.pruned_dead_count).toBe(1);
    expect(dynamic.fallbacks.length).toBeGreaterThanOrEqual(1);
  });

  it('keeps invalid provider filters closed across API model and route selectors', () => {
    const groq = makeModel({
      providers: [makeOffering({ provider_slug: 'groq', provider_model_id: 'groq-m1' })],
    });
    const params = new URLSearchParams('provider=unknown-provider');

    expect(filterApiModels([groq], params)).toEqual([]);
    expect(selectBestRoute([groq], params).recommended).toBeNull();
    expect(
      selectDynamicRoute([groq], {
        messages: [{ role: 'user', content: 'hello' }],
        providers: ['unknown-provider'] as never,
      }).recommended
    ).toBeNull();
    expect(
      selectDynamicRoute([groq], {
        messages: [{ role: 'user', content: 'hello' }],
        providers: 'groq' as never,
      }).recommended
    ).toBeNull();
    expect(
      selectDynamicRoute([groq], {
        messages: [{ role: 'user', content: 'hello' }],
        providers: [] as never,
      }).recommended
    ).toBeNull();
    expect(selectBestRoute([groq], new URLSearchParams()).recommended?.provider_slug).toBe('groq');

    const multiProvider = makeModel({
      providers: [
        makeOffering({ provider_slug: 'groq', provider_model_id: 'groq-m1' }),
        makeOffering({ provider_slug: 'nvidia', provider_model_id: 'nvidia-m1' }),
      ],
    });
    const filteredRoute = selectDynamicRoute([multiProvider], {
      messages: [{ role: 'user', content: 'hello' }],
      providers: ['groq'],
    });
    expect(
      [filteredRoute.recommended, ...filteredRoute.fallbacks].every((route) => route?.provider_slug === 'groq')
    ).toBe(true);
  });

  it('persists ReliabilityEngine state across restarts and prunes expired cooldowns', async () => {
    let now = 10_000_000;
    const engine1 = new ReliabilityEngine({}, () => now);
    engine1.recordSuccess('groq', 'llama-3.3-70b-versatile', 140);
    engine1.recordFailure('openrouter', 'no-tools:free', 400, null, 'tools not supported');
    engine1.recordFailure('cerebras', 'flaky-model', 429, '30');

    const snapshot = engine1.exportState();
    expect(snapshot.records.length).toBe(3);

    // Hydrate after 10s: cerebras cooldown still active, openrouter unsupportedTools preserved
    now += 10_000;
    const engine2 = new ReliabilityEngine({}, () => now);
    const restored = engine2.importState(snapshot);
    expect(restored).toBe(3);
    expect(engine2.getEndpointStatus('groq', 'llama-3.3-70b-versatile').ewmaTtftMs).toBe(140);
    expect(engine2.getEndpointStatus('cerebras', 'flaky-model').state).toBe('OPEN');

    const noToolsOffering = makeOffering({
      provider_slug: 'openrouter',
      provider_model_id: 'no-tools:free',
    });
    expect(engine2.checkEligibility(makeModel({}), noToolsOffering, true)?.reason).toBe(
      'runtime_tools_unsupported'
    );

    // End-to-end proxy disk persistence across stop() -> new server
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'freebench-state-'));
    const stateFile = path.join(tmpDir, 'reliability.json');
    try {
      const p1 = createFreeBenchProxyServer({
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
        reliabilityStatePath: stateFile,
        env: { GROQ_API_KEY: 'g-key' },
        fetchFn: async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }),
      });
      const info1 = await p1.start();
      await fetch(`${info1.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] }),
      });
      await p1.stop();

      const p2 = createFreeBenchProxyServer({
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
        reliabilityStatePath: stateFile,
        env: { GROQ_API_KEY: 'g-key' },
      });
      const info2 = await p2.start();
      const healthRes = await fetch(`${info2.baseUrl.replace(/\/v1$/, '')}/health`);
      const health = (await healthRes.json()) as {
        endpoint_telemetry: Array<{ providerModelId: string; sampleCount: number }>;
      };
      await p2.stop();
      expect(health.endpoint_telemetry.some((e) => e.providerModelId === 'groq-m1' && e.sampleCount === 1)).toBe(
        true
      );
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rotates multi-key pools on 429 and proactively cools keys on exhausted rate-limit headers', async () => {
    expect(
      getProviderApiKeys('groq', {
        GROQ_API_KEYS: 'k1, k2',
        GROQ_API_KEY: 'k2',
        GROQ_API_KEY_1: 'k3',
      })
    ).toEqual(['k1', 'k2', 'k3']);

    expect(parseResetDurationMs('1m30s')).toBe(90_000);
    expect(parseResetDurationMs('500ms')).toBe(500);

    const now = 5_000_000;
    const tracker = new KeyPoolAndQuotaTracker(() => now);
    const headers = new Headers({
      'x-ratelimit-remaining-requests': '0',
      'x-ratelimit-reset-requests': '10s',
    });
    const proactive = tracker.recordRateLimitHeaders('groq', 'k1', headers);
    expect(proactive.proactiveCooldownMs).toBe(10_000);
    // Subsequent selection skips k1 and selects k2
    expect(tracker.selectKey('groq', ['k1', 'k2'])).toBe('k2');

    // End-to-end proxy multi-key rotation on 429
    const usedAuths: string[] = [];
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
      env: { GROQ_API_KEYS: 'key-1,key-2' },
      fetchFn: async (_url, init) => {
        const auth = new Headers(init?.headers).get('Authorization') ?? '';
        usedAuths.push(auth);
        if (auth === 'Bearer key-1') {
          return new Response('rate limited', { status: 429, headers: { 'retry-after': '20' } });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'rotated ok' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    const { baseUrl } = await proxy.start();
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] }),
      });
      expect(res.status).toBe(200);
      expect(usedAuths).toEqual(['Bearer key-1', 'Bearer key-2']);
      const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
      expect(json.choices[0]?.message.content).toBe('rotated ok');
    } finally {
      await proxy.stop();
    }
  });

  it('handles GET/POST /api/v1/route and POST /api/v1/report-429 validation + deduplication', async () => {
    const getRes = await routeGetHandler(
      new Request('https://freebench.org/api/v1/route?task=agentic-coding')
    );
    expect([200, 404]).toContain(getRes.status);
    if (getRes.status === 200) {
      const body = (await getRes.json()) as { router_version: number; recommended: unknown };
      expect(body.router_version).toBe(2);
      expect(body.recommended).not.toBeNull();
    }

    const badPostRes = await routePostHandler(
      new Request('https://freebench.org/api/v1/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [] }),
      })
    );
    expect(badPostRes.status).toBe(400);

    const okPostRes = await routePostHandler(
      new Request('https://freebench.org/api/v1/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: 'Refactor src/auth.ts and fix TypeError' }],
          strategy: 'adaptive',
        }),
      })
    );
    expect(okPostRes.status).toBe(200);
    expect(okPostRes.headers.get('cache-control')).toBe('no-store');
    const postJson = (await okPostRes.json()) as {
      router_version: number;
      analysis: { task: string };
      recommended: { canonical_id: string };
    };
    expect(postJson.router_version).toBe(2);
    expect(postJson.analysis.task).toBe('agentic-coding');
    expect(postJson.recommended.canonical_id).toBeTruthy();

    // report-429 validation & per-IP deduplication
    const bad429 = await report429PostHandler(
      new Request('https://freebench.org/api/v1/report-429', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider_slug: 'nonexistent-provider', provider_model_id: 'x' }),
      })
    );
    expect(bad429.status).toBe(400);

    const first429 = await report429PostHandler(
      new Request('https://freebench.org/api/v1/report-429', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.42' },
        body: JSON.stringify({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile' }),
      })
    );
    expect(first429.status).toBe(200);
    expect(await first429.json()).toEqual({ ok: true });

    const second429 = await report429PostHandler(
      new Request('https://freebench.org/api/v1/report-429', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.42' },
        body: JSON.stringify({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile' }),
      })
    );
    expect(second429.status).toBe(200);
    expect(await second429.json()).toEqual({ ok: true, deduplicated: true });
  });

  it('validates selectBestRoute params, enforces cross-provider verifyPair, dynamic hedgeDelayMs, and epoch/401 key rotation', async () => {
    const harnessOnly = makeModel({
      canonical_id: 'harness-model',
      family: 'qwen',
      freebench_score: 99,
      providers: [makeOffering({ provider_slug: 'opencode', provider_model_id: 'harness/m' })],
    });
    const fastGroq = makeModel({
      canonical_id: 'llama-3.3-70b',
      family: 'llama',
      freebench_score: 82,
      providers: [
        makeOffering({ provider_slug: 'groq', provider_model_id: 'llama-3.3-70b-versatile', ttft_ms: 600 }),
      ],
    });
    const verifierNvidia = makeModel({
      canonical_id: 'qwen-3-coder',
      family: 'qwen',
      freebench_score: 95,
      providers: [
        makeOffering({ provider_slug: 'nvidia', provider_model_id: 'qwen/qwen3-coder', ttft_ms: 1200 }),
      ],
    });

    // selectBestRoute defaults directApiOnly=true and handles general-chat + invalid strategy safely
    const route = selectBestRoute(
      [harnessOnly, fastGroq],
      new URLSearchParams('task=general-chat&strategy=invalid-strategy')
    );
    expect(route.recommended?.provider_slug).toBe('groq');
    expect(route.strategy).toBe('diverse-failover');

    // Dynamic hedgeDelayMs scales with Hop 0 TTFT (verifierNvidia 1200 * 1.5 = 1800ms)
    const hedgePlan = planCascade(
      [fastGroq, verifierNvidia],
      analyzePrompt({ messages: [{ role: 'user', content: 'hi' }] }),
      { requestedModel: 'freebench/fast', configuredProviders: ['groq', 'nvidia'] },
      new ReliabilityEngine()
    );
    expect(hedgePlan.hedgeDelayMs).toBe(1800);

    // Cross-provider verifyPair
    const verifyPlan = planCascade(
      [fastGroq, verifierNvidia],
      analyzePrompt({ messages: [{ role: 'user', content: 'Refactor auth.ts' }] }),
      { requestedModel: 'freebench/verified', configuredProviders: ['groq', 'nvidia'] },
      new ReliabilityEngine()
    );
    expect(verifyPlan.verifyPair?.drafter.offering.provider_slug).not.toBe(
      verifyPlan.verifyPair?.verifier.offering.provider_slug
    );

    // Epoch & HTTP-date Retry-After parsing
    const baseNow = 1_700_000_000_000;
    expect(parseResetDurationMs('1700000045', baseNow)).toBe(45_000);
    expect(parseResetDurationMs(new Date(baseNow + 30_000).toUTCString(), baseNow)).toBe(30_000);

    // buildFallbackStack emits --strategy and --min-uptime=0 when requested
    const stack = buildFallbackStack([fastGroq], {
      ownedProviders: ['groq'],
      task: 'agentic',
      alwaysFreeOnly: true,
      directApiOnly: true,
      zeroTrainingOnly: true,
      minContext: 0,
      strategy: 'hedged-fast',
      minUptime7dPct: 0,
    });
    const proxyCfg = stack.configs.find((c) => c.id === 'freebench-proxy');
    expect(proxyCfg?.code).toContain('--strategy=hedged-fast');
    expect(proxyCfg?.code).toContain('--min-uptime=0');

    // 401 on key-1 rotates to key-2 and succeeds
    const usedAuths: string[] = [];
    const proxy = createFreeBenchProxyServer({
      models: [fastGroq],
      catalogSource: 'test',
      configuredProviders: ['groq'],
      port: 0,
      refreshIntervalMs: 0,
      env: { GROQ_API_KEYS: 'bad-key,good-key' },
      fetchFn: async (_url, init) => {
        const auth = new Headers(init?.headers).get('Authorization') ?? '';
        usedAuths.push(auth);
        if (auth === 'Bearer bad-key') return new Response('unauthorized', { status: 401 });
        return new Response(
          JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
          { status: 200 }
        );
      },
    });
    const { baseUrl } = await proxy.start();
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'freebench/auto', messages: [{ role: 'user', content: 'hi' }] }),
      });
      expect(res.status).toBe(200);
      expect(usedAuths).toEqual(['Bearer bad-key', 'Bearer good-key']);
    } finally {
      await proxy.stop();
    }
  });

  it('guards HALF_OPEN probe stampedes, learns maxObservedContext, and estimates tool_calls/CJK/multi-image tokens', () => {
    let now = 1_000_000;
    const engine = new ReliabilityEngine({}, () => now);
    // Trip circuit to OPEN (3 consecutive failures)
    engine.recordFailure('groq', 'm1', 500);
    engine.recordFailure('groq', 'm1', 500);
    engine.recordFailure('groq', 'm1', 500);
    expect(engine.getEndpointStatus('groq', 'm1').state).toBe('OPEN');

    // Advance past cooldown -> HALF_OPEN; only 1 concurrent probe may acquire the slot
    now += 120_000;
    expect(engine.getEndpointStatus('groq', 'm1').state).toBe('HALF_OPEN');
    expect(engine.acquireHalfOpenProbe('groq', 'm1')).toBe(true);
    expect(engine.acquireHalfOpenProbe('groq', 'm1')).toBe(false);
    expect(
      engine.checkEligibility(makeModel({}), makeOffering({ provider_slug: 'groq', provider_model_id: 'm1' }))
        ?.reason
    ).toBe('circuit_half_open_busy');

    // Context overflow learning
    engine.recordFailure('cerebras', 'small-ctx', 413, null, 'context length exceeded', undefined, 50_000);
    expect(
      engine.checkEligibility(
        makeModel({}),
        makeOffering({ provider_slug: 'cerebras', provider_model_id: 'small-ctx' }),
        false,
        60_000
      )?.reason
    ).toContain('runtime_context_overflow');

    // Token estimator accounts for tool_calls, 2 images, and CJK text
    const tokens = estimateRequestTokens({
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: '请解释这段代码并修复错误' },
            { type: 'image_url', image_url: { url: 'https://a.com/1.png' } },
            { type: 'image_url', image_url: { url: 'https://a.com/2.png' } },
          ],
        },
        {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: '1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.ts"}' } }],
        },
      ],
    });
    expect(tokens).toBeGreaterThan(2048);

    // Short follow-up retains prior coding context
    const followUp = analyzePrompt({
      messages: [
        { role: 'user', content: 'Refactor lib/proxy/server.ts to fix the TypeError in ```ts\nrun()\n```' },
        { role: 'assistant', content: 'Here is the patch...' },
        { role: 'user', content: 'try again' },
      ],
    });
    expect(['agentic-coding', 'coding']).toContain(followUp.task);
  });

  it('translates Anthropic vision/thinking, captures OpenAI stream usage, and serves /v1/explain + expose headers', async () => {
    const translated = anthropicToOpenAiRequest({
      model: 'freebench/auto',
      stream: true,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Describe this' },
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
          ],
        },
        { role: 'assistant', content: [{ type: 'thinking', thinking: 'hmm' }] },
      ],
    });
    expect(translated.stream_options).toEqual({ include_usage: true });
    const msgs = translated.messages as Array<{ role: string; content: unknown }>;
    expect(msgs.length).toBe(1); // thinking-only assistant turn skipped
    expect(Array.isArray(msgs[0]?.content)).toBe(true);

    const model = makeModel({
      canonical_id: 'm1',
      providers: [makeOffering({ provider_slug: 'groq', provider_model_id: 'groq-m1' })],
    });
    const proxy = createFreeBenchProxyServer({
      models: [model],
      catalogSource: 'test',
      configuredProviders: ['groq'],
      port: 0,
      refreshIntervalMs: 0,
      env: { GROQ_API_KEY: 'g-key' },
      fetchFn: async () => {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"hi"}}]}\n\n'));
            controller.enqueue(
              encoder.encode('data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":30}}\n\n')
            );
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      },
    });

    const { baseUrl } = await proxy.start();
    try {
      const explainRes = await fetch(`${baseUrl}/explain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/auto',
          messages: [{ role: 'user', content: 'Refactor auth.ts' }],
        }),
      });
      expect(explainRes.status).toBe(200);
      const explainJson = (await explainRes.json()) as {
        analysis: { task: string };
        candidates: Array<{ provider_slug: string }>;
      };
      expect(explainJson.analysis.task).toBe('agentic-coding');
      expect(explainJson.candidates[0]?.provider_slug).toBe('groq');

      const streamRes = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'freebench/auto',
          stream: true,
          messages: [{ role: 'user', content: 'hi' }],
        }),
      });
      expect(streamRes.status).toBe(200);
      expect(streamRes.headers.get('access-control-expose-headers')).toContain('X-FreeBench-Provider');
      await streamRes.text();

      const stats = proxy.getStats();
      expect(stats.promptTokens).toBe(120);
      expect(stats.completionTokens).toBe(30);
    } finally {
      await proxy.stop();
    }
  });
});
