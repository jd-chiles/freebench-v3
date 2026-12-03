import { expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PromptBreakdownMatrix } from '@/components/eval/PromptBreakdownMatrix';
import { getLeaderboardData } from '@/lib/data/queries';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock('next/cache', () => ({ unstable_cache: (callback: unknown) => callback }));
vi.mock('@/lib/supabase/client', () => ({ getSupabaseAnonClient: () => ({ from }) }));

it('suppresses a materialized score from its matching aborted run and preserves an older score', async () => {
  const evaluatedAt = '2026-12-02T11:00:00Z';
  const saved = {
    freebench_score: 60,
    fb_eval_score: 30,
    fb_eval_coding: 40,
    fb_eval_tools: 0,
    fb_eval_if: 0,
    fb_eval_reasoning: 100,
    fb_eval_version: 'v2.1.0:2026-12',
  };
  const aborted = {
    provider_slug: 'google',
    suite_version: 'v2.1.0',
    seed_tag: '2026-12',
    total_count: 20,
    prompt_results: [],
    evaluated_at: evaluatedAt,
  };
  const datasets: Record<string, unknown[]> = {
    v_leaderboard_models: [
      { ...saved, canonical_id: 'matching', fb_eval_measured_at: '2026-12-02T11:00:00+00:00' },
      { ...saved, canonical_id: 'prior', fb_eval_measured_at: '2026-12-01T11:00:00Z' },
    ],
    eval_runs: [
      { ...aborted, canonical_id: 'matching' },
      { ...aborted, canonical_id: 'prior' },
    ],
  };
  from.mockImplementation((table: string) => {
    const response = { data: datasets[table] ?? [], error: null };
    if (table === 'v_leaderboard_models') return { select: async () => response };
    const query = {
      select: () => query,
      order: () => query,
      limit: async () => response,
    };
    return query;
  });

  const { models } = await getLeaderboardData();

  expect(models).toMatchObject([
    {
      canonical_id: 'matching',
      freebench_score: 60,
      fb_eval_score: null,
      fb_eval_coding: null,
      fb_eval_tools: null,
      fb_eval_if: null,
      fb_eval_reasoning: null,
      latest_eval_status: 'aborted',
    },
    { canonical_id: 'prior', ...saved },
  ]);
});

it('shows skipped and provider-failed prompts without assigning a visible model score', () => {
  const base = { pillar: 'coding' as const, passed: false, score: 0, latencyMs: 0 };
  const element = createElement(PromptBreakdownMatrix, {
    results: [
      { ...base, promptId: 'skipped', detail: 'Deadline expired', attempted: false },
      { ...base, promptId: 'provider-failed', detail: 'Provider request failed', error: 'HTTP 503' },
      { ...base, promptId: 'wrong-answer', detail: 'Wrong answer' },
    ],
  });
  vi.stubGlobal('React', { createElement });
  let html: string;
  try {
    html = renderToStaticMarkup(element);
  } finally {
    vi.unstubAllGlobals();
  }

  expect(html).toContain('Skipped');
  expect(html).toContain('Ungraded');
  expect(html.match(/>0\.00</g)).toHaveLength(1);
});
