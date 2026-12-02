import { describe, expect, it } from 'vitest';
import { selectDynamicRoute } from '@/lib/api/router';
import { createFreeBenchProxyServer } from '@/lib/proxy/server';
import {
  ReliabilityEngine,
  analyzePrompt,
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
    let now = 1_000_000;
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
    expect(plan.hedgeDelayMs).toBe(2500);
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
});
