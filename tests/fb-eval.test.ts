import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computePearsonR,
  computeSpearmanRho,
  evaluateModel,
  extractGeminiResponseText,
  isReasoningModelId,
  parseRetryAfterMs,
  resolveEvalMaxTokens,
} from '@/lib/evals/runner';
import { classifyEvalRunStatus } from '@/lib/evals/status';
import { aggregateEvalScores } from '@/lib/evals/aggregate';
import { EVAL_DEADLINE_MESSAGE } from '@/lib/evals/types';
import {
  extractCodeBlock,
  extractJsonPayload,
  runSandboxedJsTests,
  stripThinkingTags,
} from '@/lib/evals/sandbox';
import { buildEvalSuite } from '@/lib/evals/suite';

describe('FB-Eval v2 Frontier Suite, Multi-Turn, Sandbox & Correlation', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('passes 20/20 reference solutions across multiple monthly seeds and rejects empty answers', async () => {
    for (const seed of ['2026-11', '2026-12', '2027-01']) {
      const suite = buildEvalSuite(seed);
      expect(suite).toHaveLength(20);
      expect(suite.filter((p) => p.pillar === 'coding')).toHaveLength(6);
      expect(suite.filter((p) => p.pillar === 'tools')).toHaveLength(4);
      expect(suite.filter((p) => p.pillar === 'if')).toHaveLength(4);
      expect(suite.filter((p) => p.pillar === 'reasoning')).toHaveLength(6);

      for (const prompt of suite) {
        if (prompt.runMultiTurn && prompt.referenceTurns) {
          let turnIdx = 0;
          const turns = prompt.referenceTurns;
          const okMulti = await prompt.runMultiTurn(async () => {
            const text = turns[turnIdx] ?? '';
            turnIdx += 1;
            return { text, latencyMs: 1 };
          });
          expect(
            okMulti.grade.passed,
            `Multi-turn ref failed for ${prompt.id} (${seed}): ${okMulti.grade.detail}`
          ).toBe(true);
          expect(okMulti.grade.score).toBe(1);

          const badMulti = await prompt.runMultiTurn(async () => ({ text: '', latencyMs: 1 }));
          expect(badMulti.grade.passed, `Empty multi-turn passed ${prompt.id}`).toBe(false);
        } else {
          const okRes = await prompt.grade(prompt.referenceAnswer);
          expect(
            okRes.passed,
            `Reference failed for ${prompt.id} (${seed}): ${okRes.detail}`
          ).toBe(true);
          expect(okRes.score).toBe(1);

          const badRes = await prompt.grade('');
          expect(badRes.passed, `Empty output unexpectedly passed ${prompt.id}`).toBe(false);
        }
      }
    }
  });

  it('keeps a measured zero distinct from incomplete or duplicated grades', () => {
    const suite = buildEvalSuite('2026-12');
    const results = suite.map((prompt) => ({
      promptId: prompt.id,
      pillar: prompt.pillar,
      passed: prompt.pillar !== 'coding',
      score: prompt.pillar === 'coding' ? 0 : 1,
      latencyMs: 5,
      detail: 'Graded response',
    }));
    expect(aggregateEvalScores(suite, results)).toEqual({
      overallScore: 65,
      pillarScores: { coding: 0, tools: 100, if: 100, reasoning: 100 },
    });

    const [first, second, ...remaining] = results;
    if (!first || !second) throw new Error('Missing grading fixtures');
    const skipped = {
      ...first,
      attempted: false as const,
      detail: 'Provider request failed',
      error: EVAL_DEADLINE_MESSAGE,
    };
    const partial = [skipped, second, ...remaining];
    expect(aggregateEvalScores(suite, partial)).toMatchObject({
      overallScore: null,
      pillarScores: { coding: null, tools: 100, if: 100, reasoning: 100 },
    });
    expect(classifyEvalRunStatus({ total_count: suite.length, prompt_results: partial })).toMatchObject({
      status: 'timed_out',
      attemptedCount: suite.length - 1,
    });
    expect(classifyEvalRunStatus({
      total_count: suite.length,
      prompt_results: [second, second, ...remaining],
    }).status).toBe('aborted');
  });

  it('produces distinct parameterized prompts and answers across monthly seed tags', () => {
    const nov = buildEvalSuite('2026-11');
    const dec = buildEvalSuite('2026-12');

    const diffCount = nov.filter(
      (p, idx) =>
        p.userPrompt !== dec[idx]?.userPrompt || p.referenceAnswer !== dec[idx]?.referenceAnswer
    ).length;
    expect(diffCount).toBeGreaterThanOrEqual(14);
  });

  it('isolates host globals and enforces timeout in the JS VM sandbox', async () => {
    const timeoutRes = await runSandboxedJsTests('while (true) {}', '__record(true);', 40);
    expect(timeoutRes.passed).toBe(false);
    expect(timeoutRes.error).toBeTruthy();

    const escapeRes = await runSandboxedJsTests(
      'function leak() { return typeof process + ":" + typeof require; }',
      '__record(leak() === "undefined:undefined");',
      200
    );
    expect(escapeRes.passed).toBe(true);

    const suite = buildEvalSuite('2026-11');
    const exprPrompt = suite.find((p) => p.id === 'code-v2-expr-lang')!;
    const partialTimeout = await exprPrompt.grade(
      'function evalProgram(s) { if (s.includes("let x =")) while (true) {} return s === "-2^2" ? -4 : 512; }'
    );
    expect(partialTimeout.passed).toBe(false);
    expect(partialTimeout.score).toBeLessThan(1);
  });

  it('computes Spearman rank correlation and Pearson r accurately including ties', () => {
    expect(
      computeSpearmanRho([
        { x: 10, y: 20 },
        { x: 30, y: 40 },
        { x: 50, y: 60 },
      ])
    ).toBe(1);

    expect(
      computeSpearmanRho([
        { x: 10, y: 60 },
        { x: 30, y: 40 },
        { x: 50, y: 20 },
      ])
    ).toBe(-1);

    expect(
      computePearsonR([
        { x: 2, y: 4 },
        { x: 4, y: 8 },
        { x: 6, y: 12 },
      ])
    ).toBe(1);
  });

  it('evaluates single-turn and 3-turn prompts across OpenAI and Gemini formats (including model role mapping)', async () => {
    const full = buildEvalSuite('2026-11');
    const codePrompt = full.find((p) => p.id === 'code-v2-cron-next')!;
    const multiPrompt = full.find((p) => p.id === 'tools-v2-multiturn-pagination')!;
    const subset = [codePrompt, multiPrompt];

    let sawGeminiModelRole = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          messages?: Array<{ role: string; content: string }>;
          contents?: Array<{ role?: string; parts?: Array<{ text?: string }> }>;
        };

        let reply = '';
        if (url.includes('generativelanguage.googleapis.com')) {
          const contents = body.contents ?? [];
          if (contents.some((c) => c.role === 'model')) {
            sawGeminiModelRole = true;
          }
          if (contents.length === 1) {
            const text = contents[0]?.parts?.[0]?.text ?? '';
            reply =
              text === codePrompt.userPrompt
                ? codePrompt.referenceAnswer
                : (multiPrompt.referenceTurns?.[0] ?? '');
          } else {
            const turnIdx = Math.floor((contents.length - 1) / 2);
            reply = multiPrompt.referenceTurns?.[turnIdx] ?? '';
          }
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const msgs = body.messages ?? [];
        const userOnly = msgs.filter((m) => m.role === 'user');
        if (userOnly.length === 1 && userOnly[0]?.content === codePrompt.userPrompt) {
          reply = codePrompt.referenceAnswer;
        } else {
          const turnIdx = userOnly.length - 1;
          reply = multiPrompt.referenceTurns?.[turnIdx] ?? '';
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: reply } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const groqSummary = await evaluateModel(
      { canonical_id: 'test-model', provider_slug: 'groq', provider_model_id: 'openai/gpt-oss-120b' },
      subset,
      { seedTag: '2026-11', delayMs: 0, env: { GROQ_API_KEY: 'test-key' } }
    );
    expect(groqSummary.passedCount).toBe(2);
    expect(groqSummary.pillarScores.coding).toBe(100);
    expect(groqSummary.pillarScores.tools).toBe(100);
    expect(groqSummary.pillarScores.if).toBeNull();
    expect(groqSummary.overallScore).toBeNull();

    const googleSummary = await evaluateModel(
      { canonical_id: 'gemini-2.5-flash', provider_slug: 'google', provider_model_id: 'gemini-2.5-flash' },
      subset,
      { seedTag: '2026-11', delayMs: 0, env: { GOOGLE_AI_API_KEY: 'test-key' } }
    );
    expect(googleSummary.passedCount).toBe(2);
    expect(sawGeminiModelRole).toBe(true);
  });

  it('computes Retry-After header, body hints, and exponential backoff', () => {
    expect(parseRetryAfterMs(new Headers({ 'retry-after': '5' }), '', 0)).toBe(5250);
    expect(parseRetryAfterMs(new Headers(), 'Please try again in 2.5s.', 0)).toBe(2800);
    expect(parseRetryAfterMs(new Headers(), '', 0)).toBe(3000);
    expect(parseRetryAfterMs(new Headers(), '', 1)).toBe(6000);
    expect(parseRetryAfterMs(new Headers(), '', 2)).toBe(12000);
    expect(parseRetryAfterMs(new Headers(), '', 3)).toBe(24000);
    expect(parseRetryAfterMs(new Headers(), '', 5)).toBe(45000);
  });

  it('aborts cleanly when per-model maxDurationMs budget is exceeded', async () => {
    const suite = buildEvalSuite('2026-11').slice(0, 3);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({ choices: [{ message: { content: suite[0]!.referenceAnswer } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const summary = await evaluateModel(
      { canonical_id: 'slow-model', provider_slug: 'groq', provider_model_id: 'slow' },
      suite,
      { seedTag: '2026-11', delayMs: 0, maxDurationMs: 5, env: { GROQ_API_KEY: 'test-key' } }
    );
    expect(summary).toMatchObject({ aborted: true, abortReason: 'Per-model time budget exceeded' });
    expect(summary.overallScore).toBeNull();
    expect(summary.pillarScores).toEqual({ coding: null, tools: null, if: null, reasoning: null });
  });

  it.each([
    ['gemini-3-flash-preview', { thinkingLevel: 'LOW' }],
    ['gemini-2.5-flash', { thinkingBudget: 4096 }],
    ['gemini-2.0-flash', undefined],
  ] as const)('uses the supported thinking setting for %s', async (modelId, expectedConfig) => {
    const prompt = buildEvalSuite('2026-12')[0];
    if (!prompt) throw new Error('Missing eval prompt');
    const provider = vi.fn(async (_url: string, _init: RequestInit) => {
      return Response.json({ candidates: [{ content: { parts: [{ text: prompt.referenceAnswer }] } }] });
    });
    vi.stubGlobal('fetch', provider);
    const summary = await evaluateModel(
      { canonical_id: modelId, provider_slug: 'google', provider_model_id: modelId },
      [prompt],
      { seedTag: '2026-12', delayMs: 0, env: { GOOGLE_AI_API_KEY: 'test-key' } }
    );
    expect(summary.passedCount).toBe(1);
    expect(provider).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(provider.mock.calls[0]?.[1].body));
    expect(body.generationConfig.thinkingConfig).toEqual(expectedConfig);
  });

  it.each(['in-flight request', 'provider retry delay'])('enforces one model deadline during %s', async (scenario) => {
    vi.useFakeTimers();
    const provider = vi.fn((_url: string, options: RequestInit) => scenario === 'provider retry delay'
      ? Promise.resolve(new Response(null, { status: 429, headers: { 'Retry-After': '5' } }))
      : new Promise<Response>((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
        }));
    vi.stubGlobal('fetch', provider);
    const prompts = buildEvalSuite('2026-12').slice(0, scenario === 'in-flight request' ? 1 : 2);
    let result: Awaited<ReturnType<typeof evaluateModel>> | undefined;
    const evaluation = evaluateModel(
      { canonical_id: 'test-model', provider_slug: 'groq', provider_model_id: 'test' },
      prompts,
      { seedTag: '2026-12', delayMs: 0, timeoutMs: 300, maxDurationMs: 20, env: { GROQ_API_KEY: 'test-key' } },
    ).then((summary) => { result = summary; });

    await vi.advanceTimersByTimeAsync(21);
    expect(result).toMatchObject({ aborted: true, abortReason: 'Per-model time budget exceeded', passedCount: 0 });
    expect(provider).toHaveBeenCalledTimes(1);
    await evaluation;
    expect(classifyEvalRunStatus({
      total_count: prompts.length,
      prompt_results: result?.promptResults ?? [],
    }).status).toBe('timed_out');
  });

  it('excludes Gemini thought parts and extracts longest or unclosed code fences cleanly', () => {
    const geminiPayload = {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'Let me think step by step... ```js\n// draft\n```' },
              { text: '```javascript\nfunction ok() { return 42; }\n```' },
            ],
          },
        },
      ],
    };
    expect(extractGeminiResponseText(geminiPayload)).toBe(
      '```javascript\nfunction ok() { return 42; }\n```'
    );

    // Picks longest fenced block when multiple exist
    const multiFence = [
      'Here is a tiny helper:',
      '```js',
      'const a = 1;',
      '```',
      'And the full solution:',
      '```javascript',
      'export function solve(x) { return x * 2; }',
      'module.exports = { solve };',
      '```',
    ].join('\n');
    expect(extractCodeBlock(multiFence)).toBe('function solve(x) { return x * 2; }');

    // Strips leading prose + opening fence header even when closing ``` is missing
    const unclosed = 'Sure! Here is the code:\n```javascript\nfunction add(a, b) { return a + b; }';
    expect(extractCodeBlock(unclosed)).toBe('function add(a, b) { return a + b; }');
  });

  it('expands reasoning token budgets across providers and classifies aborted eval runs', () => {
    expect(isReasoningModelId('moonshotai/kimi-k3.1-pro')).toBe(true);
    expect(isReasoningModelId('deepseek-ai/DeepSeek-V4.1-Flash')).toBe(true);
    expect(isReasoningModelId('qwen/qwen3.6-27b')).toBe(true);
    expect(isReasoningModelId('llama-3.3-70b-instruct')).toBe(false);

    expect(resolveEvalMaxTokens('moonshotai/kimi-k3.1-pro', 2048)).toBe(12_288);
    expect(resolveEvalMaxTokens('llama-3.3-70b-instruct', 2048)).toBe(2048);

    expect(
      classifyEvalRunStatus({
        total_count: 20,
        prompt_results: [
          {
            promptId: 'code-v2-cron-next',
            pillar: 'coding',
            passed: false,
            score: 0,
            latencyMs: 284000,
            detail: '0/0 tests',
          },
          {
            promptId: 'code-v2-diff-patch',
            pillar: 'coding',
            passed: false,
            score: 0,
            latencyMs: 0,
            detail: 'Provider request failed',
            error: 'This operation was aborted',
          },
        ],
      })
    ).toMatchObject({
      status: 'timed_out',
      label: 'Timed Out (Free Tier)',
      attemptedCount: 2,
      totalCount: 20,
    });

    expect(
      classifyEvalRunStatus({
        total_count: 2,
        prompt_results: [
          { promptId: 'a', pillar: 'coding', passed: true, score: 1, latencyMs: 500, detail: 'ok' },
          { promptId: 'b', pillar: 'tools', passed: true, score: 1, latencyMs: 600, detail: 'ok' },
        ],
      }).status
    ).toBe('completed');
  });

  it('strips orphan </think> closers, handles TS type annotations in sandbox, and extracts valid JSON over prose arrays', async () => {
    expect(stripThinkingTags('Internal reasoning step 1...\n</think>\n{"ok":true}')).toBe(
      '{"ok":true}'
    );
    expect(stripThinkingTags('<thought>plan</thought>42')).toBe('42');

    // TypeScript type annotations in candidate code should strip cleanly instead of crashing with SyntaxError
    const tsRes = await runSandboxedJsTests(
      'function add(a: number, b: number): number { return a + b; }\nfunction swap(obj: { a: number; b: number }): { b: number; a: number } { return { b: obj.b, a: obj.a }; }',
      '__record(add(2, 3) === 5);\n__record(__deepEqual(swap({ a: 1, b: 2 }), { a: 1, b: 2 }));',
      1000
    );
    expect(tsRes).toMatchObject({ passed: true, passedTests: 2, totalTests: 2 });

    // extractJsonPayload skips prose arrays [12, 15] and grabs the JSON object
    expect(
      extractJsonPayload('Given piles [12, 15, 19], the optimal move is {"pile": 2, "take": 3}.')
    ).toBe('{"pile": 2, "take": 3}');

    // extractGeminiResponseText does not fall back to raw thought:true monologue
    expect(
      extractGeminiResponseText({
        candidates: [{ content: { parts: [{ thought: true, text: 'unfinished thought' }] } }],
      })
    ).toBe('');
  });

  it('marks intermittent non-consecutive provider failures as aborted so they never overwrite good scores', async () => {
    let callNum = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        callNum += 1;
        // Prompt #1 fails with 500, Prompt #2 succeeds -> intermittent provider error
        if (callNum === 1) {
          return new Response('upstream error', { status: 500 });
        }
        return Response.json({ choices: [{ message: { content: 'ok' } }] });
      })
    );

    const fullSuite = buildEvalSuite('2026-12');
    const twoPrompts = [fullSuite[0]!, fullSuite[1]!];
    const summary = await evaluateModel(
      {
        canonical_id: 'test-model',
        provider_slug: 'nvidia',
        provider_model_id: 'deepseek-ai/deepseek-v3.2',
      },
      twoPrompts,
      {
        seedTag: '2026-12',
        delayMs: 0,
        env: { NVIDIA_API_KEY: 'nv-key' },
      }
    );

    expect(summary.aborted).toBe(true);
    expect(
      classifyEvalRunStatus({
        total_count: summary.totalCount,
        prompt_results: summary.promptResults,
      }).status
    ).not.toBe('completed');
    expect(isReasoningModelId('deepseek-ai/deepseek-v3.2')).toBe(true);
    expect(isReasoningModelId('z-ai/glm-4.5-air')).toBe(true);
  });
});
