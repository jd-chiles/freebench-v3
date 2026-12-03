import { describe, expect, it } from 'vitest';
import seedSnapshotRaw from '@/data/seed-snapshot.json';
import {
  buildAvailabilityEventDraft,
  buildDegradationAlertDraft,
  buildXIntentUrl,
  countXChars,
  generateSocialDrafts,
  selectSocialHashtags,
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

  it('filters high-signal events, completed FB-Eval runs, KOL releases, and deduplicates drafts', () => {
    const qualifiedTopLeader = [...seedModels]
      .filter((m) => typeof m.freebench_score === 'number' && (m.benchmark_coverage ?? 0) >= 2)
      .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0))[0]!;

    const events: AvailabilityEventRecord[] = [
      {
        id: 1,
        event_type: 'new_leader',
        canonical_id: qualifiedTopLeader.canonical_id,
        provider_slug: 'google',
        provider_model_id: 'gemini-4-hydrogen',
        freebench_score: qualifiedTopLeader.freebench_score ?? 71.08,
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
        canonical_id: qualifiedTopLeader.canonical_id,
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
        passed_count: 1,
        total_count: 1,
        avg_latency_ms: 900,
        prompt_results: [
          {
            promptId: 'code-1',
            pillar: 'coding',
            passed: true,
            score: 1,
            latencyMs: 900,
            detail: 'Passed',
          },
        ],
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

    const lowScoreIdx = drafts.findIndex((d) => d.eventKey.includes('low-score-filler'));
    const leaderIdx = drafts.findIndex((d) => d.category === 'new_leader');
    expect(lowScoreIdx).toBeGreaterThan(leaderIdx);
    expect(drafts[lowScoreIdx]?.priority).toBe(45);

    for (const draft of drafts) {
      expect(draft.charCount).toBeLessThanOrEqual(280);
      expect(draft.text).toContain('https://freebench.org');
      const tags = draft.text.match(/#[A-Za-z][A-Za-z0-9_]*/g) ?? [];
      expect(tags.length).toBeGreaterThanOrEqual(2);
      expect(tags.length).toBeLessThanOrEqual(4);
      expect(draft.intentUrl).toContain('https://x.com/intent/tweet?text=');
    }
  });

  it('excludes aborted/incomplete FB-Eval runs from social drafts', () => {
    const evalRuns: EvalRunRecord[] = [
      {
        id: 21,
        canonical_id: 'broken-aborted-model',
        provider_slug: 'google',
        provider_model_id: 'broken/model',
        suite_version: 'v2.0',
        seed_tag: '2026-12',
        overall_score: 0,
        coding_score: 0,
        tools_score: 0,
        if_score: 0,
        reasoning_score: 0,
        passed_count: 0,
        total_count: 20,
        avg_latency_ms: 0,
        prompt_results: [
          {
            promptId: 'p1',
            pillar: 'coding',
            passed: false,
            score: 0,
            latencyMs: 500,
            detail: 'Provider request failed',
            error: 'HTTP 429 rate limit',
          },
        ],
        evaluated_at: '2026-12-01T10:00:00Z',
      },
    ];

    const drafts = generateSocialDrafts({
      models: seedModels,
      events: [],
      evalRuns,
      pulseItems: [],
      siteUrl: 'https://freebench.org',
    });

    expect(drafts.some((d) => d.eventKey.includes('broken-aborted-model'))).toBe(false);
  });

  it('uses weekly eventKeys for new_leader and skips stale leaders', () => {
    const qualifiedRanked = [...seedModels]
      .filter((m) => typeof m.freebench_score === 'number' && (m.benchmark_coverage ?? 0) >= 2)
      .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0));
    const currentLeader = qualifiedRanked[0]!;
    const runnerUp = qualifiedRanked[1]!;

    const day1 = buildAvailabilityEventDraft(
      {
        event_type: 'new_leader',
        canonical_id: currentLeader.canonical_id,
        provider_slug: 'google',
        freebench_score: currentLeader.freebench_score ?? 70,
        headline: 'Leader day 1',
        summary_md: '',
        detected_at: '2026-11-30T10:00:00Z',
      },
      { siteUrl: 'https://freebench.org', model: currentLeader }
    );
    const day2SameWeek = buildAvailabilityEventDraft(
      {
        event_type: 'new_leader',
        canonical_id: currentLeader.canonical_id,
        provider_slug: 'google',
        freebench_score: currentLeader.freebench_score ?? 70,
        headline: 'Leader day 2',
        summary_md: '',
        detected_at: '2026-12-01T10:00:00Z',
      },
      { siteUrl: 'https://freebench.org', model: currentLeader }
    );

    expect(day1.eventKey).toMatch(/^new_leader:.+:\d{4}-W\d{2}$/);
    expect(day1.eventKey).toBe(day2SameWeek.eventKey);

    const drafts = generateSocialDrafts({
      models: seedModels,
      events: [
        {
          id: 99,
          event_type: 'new_leader',
          canonical_id: runnerUp.canonical_id,
          provider_slug: 'groq',
          provider_model_id: null,
          freebench_score: runnerUp.freebench_score ?? 60,
          headline: 'Stale leader',
          summary_md: '',
          detected_at: '2026-12-01T08:00:00Z',
          published_channels: [],
        },
      ],
      evalRuns: [],
      pulseItems: [],
      siteUrl: 'https://freebench.org',
    });

    expect(drafts.some((d) => d.category === 'new_leader')).toBe(false);
  });

  it('builds <=280 char drafts with optimized hashtags for quota, unscored drops, and degradation alerts', () => {
    const quotaDraft = buildAvailabilityEventDraft(
      {
        event_type: 'quota_changed',
        canonical_id: 'gemini-3-flash',
        provider_slug: 'google',
        freebench_score: 65,
        headline: 'Gemini 3 Flash quota updated on google',
        summary_md: 'Free limits on **google** changed from 15 RPM / 500 RPD to 10 RPM / 250 RPD.',
        detected_at: '2026-12-01T12:00:00Z',
      },
      { siteUrl: 'https://freebench.org' }
    );

    const unscoredDropDraft = buildAvailabilityEventDraft(
      {
        event_type: 'model_dropped',
        canonical_id: 'removed-model-x',
        provider_slug: 'groq',
        freebench_score: null,
        headline: 'removed-model-x dropped from groq free tier',
        summary_md: 'No longer listed.',
        detected_at: '2026-12-01T12:00:00Z',
      },
      { siteUrl: 'https://freebench.org', replacement: seedModels[0] }
    );

    const degradedDraft = buildDegradationAlertDraft(
      {
        provider: 'openrouter',
        displayName: 'OpenRouter (Free)',
        avgUptime7d: 62.5,
        probedCount: 4,
        rateLimitReports24h: 19,
      },
      'https://freebench.org'
    );

    for (const draft of [quotaDraft, unscoredDropDraft, degradedDraft]) {
      expect(draft.charCount).toBeLessThanOrEqual(280);
      expect(draft.intentUrl).toContain('https://x.com/intent/tweet?text=');
      const tags = draft.text.match(/#[A-Za-z][A-Za-z0-9_]*/g) ?? [];
      expect(tags.length).toBeGreaterThanOrEqual(2);
      expect(tags.length).toBeLessThanOrEqual(4);
    }

    const brandTags = selectSocialHashtags('eval_result', 'Gemini 3 Flash via Google AI Studio');
    expect(brandTags).toContain('#Gemini');
    expect(brandTags).toContain('#GoogleAI');
    expect(brandTags.length).toBe(4);
  });
});
