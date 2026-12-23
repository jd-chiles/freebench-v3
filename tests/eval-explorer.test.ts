import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { EvalExplorerClient } from '@/components/eval/EvalExplorerClient';
import type { EvalRunRecord } from '@/lib/supabase/types';

const run = (canonicalId: string): EvalRunRecord => ({
  id: canonicalId === 'listed-model' ? 1 : 2,
  canonical_id: canonicalId,
  provider_slug: 'groq',
  provider_model_id: `${canonicalId}-api`,
  suite_version: 'v2.2.0',
  seed_tag: '2026-12',
  overall_score: null,
  coding_score: null,
  tools_score: null,
  if_score: null,
  reasoning_score: null,
  passed_count: 0,
  total_count: 20,
  avg_latency_ms: null,
  prompt_results: [],
  evaluated_at: '2026-12-23T00:00:00Z',
});

it('links active models but keeps historical runs for removed models unlinked', () => {
  vi.stubGlobal('React', React);
  try {
    const html = renderToStaticMarkup(createElement(EvalExplorerClient, {
      runs: [run('listed-model'), run('removed-model')],
      modelMap: {
        'listed-model': { displayName: 'Listed Model', freebenchScore: null, contextWindow: 32_000 },
      },
    }));

    expect(html).toContain('href="/models/listed-model"');
    expect(html).not.toContain('href="/models/removed-model"');
    expect(html).toContain('Model not currently listed');
    expect(html).toContain('removed-model');
  } finally {
    vi.unstubAllGlobals();
  }
});

