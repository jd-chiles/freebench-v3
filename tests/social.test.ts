import { describe, expect, it } from 'vitest';
import seedSnapshotRaw from '@/data/seed-snapshot.json';
import {
  buildXIntentUrl,
  countXChars,
  generateSocialDrafts,
  trimToXLimit,
} from '@/lib/social/generator';
import type {
  AvailabilityEventRecord,
  EvalRunRecord,
  LeaderboardModel,
  PulseItemRecord,
} from '@/lib/supabase/types';

describe('Social Post Draft Generator & X Intent Links', () => {
  const seedModels = (seedSnapshotRaw as { models: LeaderboardModel[] }).models;

  it('counts URLs as 23 X characters and trims prose without truncating trailing URLs', () => {
    const url = 'https://freebench.org/models/very-long-canonical-model-identifier-name';
    expect(countXChars(`Hello ${url}`)).toBe(6 + 23);

    const longBody = 'A'.repeat(280);
    const trimmed = trimToXLimit(`${longBody}\n\n#AI #LLM #AICoding\n${url}`, 280);
    expect(countXChars(trimmed)).toBeLessThanOrEqual(280);
    expect(trimmed).toContain('#AI #LLM #AICoding');
    expect(trimmed.endsWith(url)).toBe(true);

    const intent = buildXIntentUrl(trimmed);
    expect(intent.startsWith('https://x.com/intent/tweet?text=')).toBe(true);
  });

  it('filters high-signal events, FB-Eval runs, KOL releases, and deduplicates drafts', () => {
    const events: AvailabilityEventRecord[] = [
      {
        id: 1,
        event_type: 'new_leader',
        canonical_id: seedModels[0]!.canonical_id,
        provider_slug: 'google',
        provider_model_id: 'gemini-4-hydrogen',
        freebench_score: 71.08,
        headline: 'New #1 leader',
        summary_md: '',
        detected_at: '2026-11-30T10:00:00Z',
        published_channels: [],
      },
      {
        id: 2,
        event_type: 'model_added',
        canonical_id: 'low-score-filler',
        provider_slug: 'cohere',
        provider_model_id: 'filler-1b',
        freebench_score: 31.2,
        headline: 'Low-score filler added',
        summary_md: '',
        detected_at: '2026-11-30T09:00:00Z',
        published_channels: [],
      },
      {
        id: 3,
        event_type: 'model_dropped',
        canonical_id: seedModels[0]!.canonical_id,
        provider_slug: 'groq',
        provider_model_id: 'llama-3.3-70b-versatile',
        freebench_score: 65,
        headline: 'Dropped',
        summary_md: '',
        detected_at: '2026-11-30T08:00:00Z',
        published_channels: [],
      },
    ];

    const evalRuns: EvalRunRecord[] = [
      {
        id: 10,
        canonical_id: 'stealth-test-model',
        provider_slug: 'kilo',
        provider_model_id: 'stealth/test:free',
        suite_version: 'v2.0',
        seed_tag: '2026-11',
        overall_score: 68.5,
        coding_score: 75,
        tools_score: 70,
        if_score: 60,
        reasoning_score: 65,
        passed_count: 14,
        total_count: 20,
        avg_latency_ms: 900,
        prompt_results: [],
        evaluated_at: '2026-11-30T11:00:00Z',
      },
    ];

    const pulseItems: PulseItemRecord[] = [
      {
        source_id: 'cline-releases',
        source_name: 'Cline Releases',
        source_handle: null,
        source_type: 'agent_release',
        category_tags: ['agent'],
        title: 'v3.20.0',
        summary: null,
        url: 'https://github.com/cline/cline/releases/tag/v3.20.0',
        published_at: '2026-11-30T07:00:00Z',
      },
    ];

    const drafts = generateSocialDrafts({
      models: seedModels,
      events,
      evalRuns,
      pulseItems,
      siteUrl: 'https://freebench.org',
      maxDrafts: 12,
    });

    expect(drafts.some((d) => d.category === 'new_leader')).toBe(true);
    expect(drafts.some((d) => d.category === 'eval_result')).toBe(true);
    expect(drafts.some((d) => d.category === 'model_dropped')).toBe(true);
    expect(drafts.some((d) => d.category === 'kol_commentary')).toBe(true);
    expect(drafts.some((d) => d.category === 'leaderboard_recap')).toBe(true);
    expect(drafts.some((d) => d.eventKey.includes('low-score-filler'))).toBe(false);

    for (const draft of drafts) {
      expect(draft.charCount).toBeLessThanOrEqual(280);
      expect(draft.text).toContain('https://freebench.org');
      expect(draft.text.match(/#[A-Za-z0-9]+/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
      expect(draft.intentUrl).toContain('https://x.com/intent/tweet?text=');
    }
  });
});
