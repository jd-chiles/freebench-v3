import { classifyEvalRunStatus } from '@/lib/evals/status';
import { getProvidersConfig } from '@/lib/providers/types';
import type {
  AvailabilityEventRecord,
  EvalRunRecord,
  LeaderboardModel,
  ProviderSlug,
  PulseItemRecord,
} from '@/lib/supabase/types';

export type SocialDraftCategory =
  | 'new_leader'
  | 'eval_result'
  | 'model_dropped'
  | 'model_added'
  | 'quota_changed'
  | 'provider_degraded'
  | 'kol_commentary'
  | 'leaderboard_recap';

export interface SocialDraft {
  eventKey: string;
  category: SocialDraftCategory;
  priority: number;
  title: string;
  text: string;
  intentUrl: string;
  sourceUrl: string;
  ogImageUrl: string | null;
  detectedAt: string;
  charCount: number;
}

export interface SocialGeneratorInput {
  models: LeaderboardModel[];
  events: AvailabilityEventRecord[];
  evalRuns: EvalRunRecord[];
  pulseItems: PulseItemRecord[];
  siteUrl?: string;
  maxDrafts?: number;
}

type EvalScoreField = 'overall_score' | 'coding_score' | 'tools_score' | 'if_score' | 'reasoning_score';
type ScoredEvalRun = EvalRunRecord & Record<EvalScoreField, number>;

function hasCompleteScores(run: EvalRunRecord): run is ScoredEvalRun {
  return [run.overall_score, run.coding_score, run.tools_score, run.if_score, run.reasoning_score]
    .every((score) => typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100);
}

const DIRECT_API_EVAL_PROVIDERS = new Set<ProviderSlug>([
  'google',
  'groq',
  'cerebras',
  'cloudflare',
  'kilo',
  'openrouter',
  'nvidia',
  'mistral',
]);

const BRAND_HASHTAGS: ReadonlyArray<[RegExp, string]> = [
  [/gemini/i, '#Gemini'],
  [/deepseek/i, '#DeepSeek'],
  [/qwen/i, '#Qwen'],
  [/llama/i, '#Llama'],
  [/claude/i, '#Claude'],
  [/anthropic/i, '#Anthropic'],
  [/\bgpt\b|openai/i, '#OpenAI'],
  [/grok|\bxai\b/i, '#Grok'],
  [/kimi/i, '#Kimi'],
  [/mistral/i, '#Mistral'],
  [/gemma/i, '#Gemma'],
  [/nemotron/i, '#Nemotron'],
  [/\bglm\b/i, '#GLM'],
  [/minimax/i, '#MiniMax'],
  [/stepfun/i, '#StepFun'],
  [/\bphi[-_\s]?\d/i, '#Phi'],
  [/cohere|command[-\s]/i, '#Cohere'],
  [/arcee|trinity/i, '#Arcee'],
  [/hunyuan/i, '#Hunyuan'],
  [/exaone/i, '#Exaone'],
  [/groq/i, '#Groq'],
  [/cerebras/i, '#Cerebras'],
  [/openrouter/i, '#OpenRouter'],
  [/nvidia/i, '#NVIDIA'],
  [/cloudflare/i, '#Cloudflare'],
  [/google/i, '#GoogleAI'],
  [/cursor/i, '#Cursor'],
  [/windsurf/i, '#Windsurf'],
  [/cline/i, '#Cline'],
  [/opencode/i, '#OpenCode'],
  [/aider/i, '#Aider'],
  [/kilo/i, '#KiloCode'],
  [/ollama/i, '#Ollama'],
  [/hugging\s*face/i, '#HuggingFace'],
];

const CATEGORY_BASE_HASHTAGS: Readonly<Record<SocialDraftCategory, readonly string[]>> = {
  new_leader: ['#AI', '#LLM', '#AICoding', '#FreeAPI'],
  eval_result: ['#AIBenchmarks', '#LLM', '#AI', '#AICoding'],
  model_dropped: ['#LLM', '#DevTools', '#AI', '#FreeAPI'],
  model_added: ['#AI', '#LLM', '#FreeAPI', '#AICoding'],
  quota_changed: ['#FreeAPI', '#LLM', '#DevTools', '#AI'],
  provider_degraded: ['#AI', '#LLM', '#DevOps', '#FreeAPI'],
  kol_commentary: ['#AICoding', '#AI', '#DevTools', '#LLM'],
  leaderboard_recap: ['#AI', '#LLM', '#AICoding', '#FreeAPI'],
};

/**
 * Selects up to 4 relevant, non-spammy AI/developer hashtags (up to 2 brand/entity tags
 * plus category base tags) for an X post draft.
 */
export function selectSocialHashtags(
  category: SocialDraftCategory,
  contextText: string
): string[] {
  const tags: string[] = [];
  const seenLower = new Set<string>();

  for (const [pattern, tag] of BRAND_HASHTAGS) {
    if (pattern.test(contextText)) {
      const lower = tag.toLowerCase();
      if (!seenLower.has(lower)) {
        seenLower.add(lower);
        tags.push(tag);
      }
      if (tags.length >= 2) break;
    }
  }

  for (const baseTag of CATEGORY_BASE_HASHTAGS[category]) {
    const lower = baseTag.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.add(lower);
      tags.push(baseTag);
    }
    if (tags.length >= 4) break;
  }

  return tags.slice(0, 4);
}

/**
 * Counts X (Twitter) character length where every `https://...` URL counts as 23 chars.
 */
export function countXChars(text: string): number {
  const withoutUrls = text.replace(/https?:\/\/\S+/g, (url) => 'x'.repeat(Math.min(23, url.length)));
  const urlMatches = text.match(/https?:\/\/\S+/g) ?? [];
  let delta = 0;
  for (const url of urlMatches) {
    delta += 23 - Math.min(23, url.length);
  }
  return withoutUrls.length + delta;
}

/**
 * Trims a post body cleanly to fit within X's 280-char limit while preserving trailing
 * hashtag and URL lines.
 */
export function trimToXLimit(text: string, maxChars: number = 280): string {
  const normalized = text.trim();
  if (countXChars(normalized) <= maxChars) {
    return normalized;
  }

  const lines = normalized.split('\n');
  const lastLine = lines[lines.length - 1]?.trim() ?? '';
  const hasTrailingUrl = /^https?:\/\/\S+$/.test(lastLine);

  if (!hasTrailingUrl) {
    const sliced = normalized.slice(0, Math.max(0, maxChars - 1)).trimEnd();
    return `${sliced}…`;
  }

  const prevLine = lines[lines.length - 2]?.trim() ?? '';
  const hasHashtagLine = /^(?:#[A-Za-z0-9_]+\s*)+$/.test(prevLine);
  const bodyLines = hasHashtagLine ? lines.slice(0, -2) : lines.slice(0, -1);
  const body = bodyLines.join('\n').trim();
  const suffix = hasHashtagLine ? `\n\n${prevLine}\n${lastLine}` : `\n\n${lastLine}`;

  const budgetForBody = Math.max(20, maxChars - countXChars(suffix));
  if (countXChars(body) <= budgetForBody) {
    return `${body}${suffix}`;
  }

  let trimmedBody = body.slice(0, budgetForBody - 1).trimEnd();
  while (countXChars(`${trimmedBody}…${suffix}`) > maxChars && trimmedBody.length > 10) {
    trimmedBody = trimmedBody.slice(0, -1).trimEnd();
  }
  return `${trimmedBody}…${suffix}`;
}

/**
 * Builds a 1-click X web intent URL (`https://x.com/intent/tweet?text=...`).
 */
export function buildXIntentUrl(text: string): string {
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
}

function makeDraft(params: Omit<SocialDraft, 'intentUrl' | 'charCount'>): SocialDraft {
  const text = trimToXLimit(params.text, 280);
  return {
    ...params,
    text,
    intentUrl: buildXIntentUrl(text),
    charCount: countXChars(text),
  };
}

function formatProviderName(slug: string | null | undefined): string {
  if (!slug) return 'free API';
  const cfg = getProvidersConfig()[slug as ProviderSlug];
  return cfg ? cfg.display_name.replace(/\s*\(Free\)$/i, '') : slug;
}

function pickBestProviderLabel(model: LeaderboardModel | undefined): string {
  if (!model || model.providers.length === 0) return 'free APIs';
  const alwaysFree = model.providers.find((p) => p.tier_type === 'always_free');
  return formatProviderName((alwaysFree ?? model.providers[0])?.provider_slug);
}

function getIsoWeekKey(isoDate: string): string {
  const parsed = Date.parse(isoDate);
  const date = Number.isFinite(parsed) ? new Date(parsed) : new Date();
  const utcDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export interface BuildAvailabilityDraftOptions {
  siteUrl?: string;
  model?: LeaderboardModel;
  replacement?: LeaderboardModel;
  priority?: number;
}

/**
 * Builds a ready-to-publish X post draft (<= 280 chars with optimized hashtags and
 * 1-click intent URL) for any model availability or leaderboard event.
 */
export function buildAvailabilityEventDraft(
  evt: Pick<
    AvailabilityEventRecord,
    'event_type' | 'canonical_id' | 'provider_slug' | 'freebench_score' | 'headline' | 'summary_md'
  > & { detected_at?: string },
  opts: BuildAvailabilityDraftOptions = {}
): SocialDraft {
  const siteUrl = (opts.siteUrl ?? 'https://www.freebench.org').replace(/\/$/, '');
  const detectedAt = evt.detected_at ?? new Date().toISOString();
  const model = opts.model;
  const name = model?.display_name ?? evt.canonical_id;
  const score = evt.freebench_score ?? model?.freebench_score ?? null;
  const providerLabel = formatProviderName(evt.provider_slug);
  const modelUrl = `${siteUrl}/models/${encodeURIComponent(evt.canonical_id)}`;

  switch (evt.event_type) {
    case 'new_leader': {
      const bestProvider = evt.provider_slug ? providerLabel : pickBestProviderLabel(model);
      const tags = selectSocialHashtags('new_leader', `${name} ${bestProvider}`).join(' ');
      return makeDraft({
        eventKey: `new_leader:${evt.canonical_id}:${getIsoWeekKey(detectedAt)}`,
        category: 'new_leader',
        priority: opts.priority ?? 100,
        title: `New #1 Free Model: ${name}`,
        text: `New #1 free LLM on FreeBench: ${name}${score != null ? ` (${score.toFixed(1)} composite)` : ''}.\n\nLive for $0 on ${bestProvider} — no credit card required.\n\n${tags}\n${modelUrl}`,
        sourceUrl: modelUrl,
        ogImageUrl: `${modelUrl}/opengraph-image`,
        detectedAt,
      });
    }
    case 'model_dropped': {
      const replacement = opts.replacement;
      const replacementText = replacement
        ? `Top drop-in free replacement: ${replacement.display_name} (${pickBestProviderLabel(replacement)}).`
        : 'Check live alternatives & auto-failover routes:';
      const targetUrl = `${siteUrl}/best/agentic-coding`;
      const tags = selectSocialHashtags(
        'model_dropped',
        `${name} ${evt.provider_slug ?? ''} ${replacement?.display_name ?? ''}`
      ).join(' ');
      return makeDraft({
        eventKey: `model_dropped:${evt.canonical_id}:${evt.provider_slug ?? 'any'}:${detectedAt.slice(0, 10)}`,
        category: 'model_dropped',
        priority: opts.priority ?? 85,
        title: `Dropped: ${name} from ${providerLabel}`,
        text: `Heads up: ${providerLabel} just dropped ${name} from its free tier.\n\n${replacementText}\n\n${tags}\n${targetUrl}`,
        sourceUrl: targetUrl,
        ogImageUrl: null,
        detectedAt,
      });
    }
    case 'quota_changed': {
      const summaryLine = evt.summary_md.replace(/[*`]/g, '').trim();
      const tags = selectSocialHashtags(
        'quota_changed',
        `${name} ${evt.provider_slug ?? ''}`
      ).join(' ');
      return makeDraft({
        eventKey: `quota_changed:${evt.canonical_id}:${evt.provider_slug ?? 'any'}:${detectedAt.slice(0, 10)}`,
        category: 'quota_changed',
        priority: opts.priority ?? 78,
        title: `Quota Update: ${name} on ${providerLabel}`,
        text: `Free-tier quota update: ${name} on ${providerLabel}.\n\n${summaryLine || evt.headline}\n\n${tags}\n${modelUrl}`,
        sourceUrl: modelUrl,
        ogImageUrl: `${modelUrl}/opengraph-image`,
        detectedAt,
      });
    }
    case 'model_added': {
      const tag =
        score !== null
          ? `FreeBench score ${score.toFixed(1)}`
          : 'Newly spotted stealth/unranked model';
      const tags = selectSocialHashtags(
        'model_added',
        `${name} ${evt.provider_slug ?? ''}`
      ).join(' ');
      return makeDraft({
        eventKey: `model_added:${evt.canonical_id}:${evt.provider_slug ?? 'any'}:${detectedAt.slice(0, 10)}`,
        category: 'model_added',
        priority: opts.priority ?? 80,
        title: `Added Free: ${name} on ${providerLabel}`,
        text: `Just spotted $0 access: ${name} is now live on ${providerLabel} (${tag}).\n\nCopy-paste setup for Cursor, Claude Code, & OpenCode:\n\n${tags}\n${modelUrl}`,
        sourceUrl: modelUrl,
        ogImageUrl: `${modelUrl}/opengraph-image`,
        detectedAt,
      });
    }
  }
}

/**
 * Builds a ready-to-publish X post draft for a degraded free-tier provider alert.
 */
export function buildDegradationAlertDraft(
  alert: {
    provider: string;
    displayName: string;
    avgUptime7d: number;
    probedCount: number;
    rateLimitReports24h: number;
  },
  siteUrl?: string
): SocialDraft {
  const baseUrl = (siteUrl ?? 'https://www.freebench.org').replace(/\/$/, '');
  const statusUrl = `${baseUrl}/status`;
  const detectedAt = new Date().toISOString();
  const tags = selectSocialHashtags(
    'provider_degraded',
    `${alert.displayName} ${alert.provider}`
  ).join(' ');

  return makeDraft({
    eventKey: `provider_degraded:${alert.provider}:${detectedAt.slice(0, 10)}`,
    category: 'provider_degraded',
    priority: 82,
    title: `Degraded: ${alert.displayName} (${alert.avgUptime7d.toFixed(1)}% 7d uptime)`,
    text: `Free-tier alert: ${alert.displayName} is showing ${alert.avgUptime7d.toFixed(1)}% 7d uptime across ${alert.probedCount} probed endpoint(s) (${alert.rateLimitReports24h}× 429 in 24h).\n\nLive provider health & auto-failover routes:\n\n${tags}\n${statusUrl}`,
    sourceUrl: statusUrl,
    ogImageUrl: null,
    detectedAt,
  });
}

/**
 * Filters high-signal leaderboard, FB-Eval, availability, and KOL pulse updates into
 * ready-to-publish X post drafts (with links in the main tweet).
 */
export function generateSocialDrafts(input: SocialGeneratorInput): SocialDraft[] {
  const siteUrl = (input.siteUrl ?? 'https://www.freebench.org').replace(/\/$/, '');
  const maxDrafts = input.maxDrafts ?? 12;

  const modelById = new Map(input.models.map((m) => [m.canonical_id, m]));
  const qualifiedRanked = [...input.models]
    .filter((m) => typeof m.freebench_score === 'number' && (m.benchmark_coverage ?? 0) >= 2)
    .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0));
  const currentQualifiedLeaderId = qualifiedRanked[0]?.canonical_id ?? null;

  const top15Ids = new Set(
    [...input.models]
      .filter((m) => typeof m.freebench_score === 'number')
      .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0))
      .slice(0, 15)
      .map((m) => m.canonical_id)
  );
  const topAlwaysFree = [...input.models]
    .filter(
      (m) =>
        typeof m.freebench_score === 'number' &&
        m.providers.some((p) => p.tier_type === 'always_free')
    )
    .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0));

  const drafts: SocialDraft[] = [];

  // 1. #1 Leader changes (deduplicated per model, skip stale leaders)
  const newestLeaderByModel = new Map<string, AvailabilityEventRecord>();
  for (const evt of input.events) {
    if (evt.event_type !== 'new_leader') continue;
    if (currentQualifiedLeaderId && evt.canonical_id !== currentQualifiedLeaderId) continue;
    const prev = newestLeaderByModel.get(evt.canonical_id);
    if (!prev || Date.parse(evt.detected_at) > Date.parse(prev.detected_at)) {
      newestLeaderByModel.set(evt.canonical_id, evt);
    }
  }
  for (const evt of newestLeaderByModel.values()) {
    drafts.push(
      buildAvailabilityEventDraft(evt, {
        siteUrl,
        model: modelById.get(evt.canonical_id),
        priority: 100,
      })
    );
  }

  // 2. Latest completed FB-Eval v2 runs (stealth & frontier; never draft aborted runs)
  const latestEvalByModel = new Map<string, ScoredEvalRun>();
  for (const run of input.evalRuns) {
    if (!hasCompleteScores(run) || classifyEvalRunStatus(run).status !== 'completed') continue;
    if (!latestEvalByModel.has(run.canonical_id)) {
      latestEvalByModel.set(run.canonical_id, run);
    }
  }
  const evalList = [...latestEvalByModel.values()].slice(0, 4);
  for (const run of evalList) {
    const model = modelById.get(run.canonical_id);
    const name = model?.display_name ?? run.canonical_id;
    const isStealth = model?.freebench_score == null;
    const label = isStealth ? 'Stealth/unranked model' : 'Frontier free model';
    const providerLabel = formatProviderName(run.provider_slug);
    const modelUrl = `${siteUrl}/models/${encodeURIComponent(run.canonical_id)}`;
    const tags = selectSocialHashtags('eval_result', `${name} ${run.provider_slug}`).join(' ');

    drafts.push(
      makeDraft({
        eventKey: `eval_result:${run.canonical_id}:${run.suite_version}:${run.seed_tag}`,
        category: 'eval_result',
        priority: 90,
        title: `FB-Eval v2: ${name} (${run.overall_score.toFixed(1)})`,
        text: `${label} tested on FB-Eval v2 (${run.passed_count}/${run.total_count} sandboxed tasks):\n\n${name} via ${providerLabel}: ${run.overall_score.toFixed(1)}/100\nCode ${run.coding_score.toFixed(0)} · Tools ${run.tools_score.toFixed(0)} · IFEval ${run.if_score.toFixed(0)} · Logic ${run.reasoning_score.toFixed(0)}\n\n${tags}\n${modelUrl}`,
        sourceUrl: modelUrl,
        ogImageUrl: `${modelUrl}/opengraph-image`,
        detectedAt: run.evaluated_at,
      })
    );
  }

  // 3. Free-tier drops, quota changes, and additions
  for (const evt of input.events) {
    if (evt.event_type === 'model_dropped') {
      const model = modelById.get(evt.canonical_id);
      const score = evt.freebench_score ?? model?.freebench_score ?? null;
      const isHighSignal =
        score === null || score >= 50 || top15Ids.has(evt.canonical_id);
      const replacement = topAlwaysFree.find((m) => m.canonical_id !== evt.canonical_id);
      drafts.push(
        buildAvailabilityEventDraft(evt, {
          siteUrl,
          model,
          replacement,
          priority: isHighSignal ? 85 : 65,
        })
      );
      continue;
    }

    if (evt.event_type === 'quota_changed') {
      drafts.push(
        buildAvailabilityEventDraft(evt, {
          siteUrl,
          model: modelById.get(evt.canonical_id),
          priority: 78,
        })
      );
      continue;
    }

    if (evt.event_type === 'model_added') {
      const model = modelById.get(evt.canonical_id);
      const score = evt.freebench_score ?? model?.freebench_score ?? null;
      const isMajorDirect =
        evt.provider_slug != null &&
        DIRECT_API_EVAL_PROVIDERS.has(evt.provider_slug as ProviderSlug);
      const isSignificant =
        (score !== null && score >= 55) || (score === null && isMajorDirect);
      drafts.push(
        buildAvailabilityEventDraft(evt, {
          siteUrl,
          model,
          priority: isSignificant ? 80 : 45,
        })
      );
    }
  }

  // 5. Curated KOL & coding-agent release commentary (max 2)
  const kolItems = input.pulseItems
    .filter((p) => p.source_type === 'kol' || p.source_type === 'agent_release')
    .slice(0, 2);
  const topCoding = topAlwaysFree[0];
  for (const item of kolItems) {
    const proxyUrl = `${siteUrl}/proxy`;
    const isRelease = item.source_type === 'agent_release';
    const hook = isRelease
      ? `${item.source_name}: ${item.title}\n\nWant to run it for $0 without hitting 429 rate limits? Point it at FreeBench Auto-Router (works with 0 API keys).`
      : `Via ${item.source_name}: "${item.title}"\n\n${topCoding ? `Current #1 free model on FreeBench: ${topCoding.display_name} (${pickBestProviderLabel(topCoding)}).` : 'Live free-tier rankings & zero-cost failover:'}`;
    const tags = selectSocialHashtags('kol_commentary', `${item.source_name} ${item.title}`).join(' ');

    drafts.push(
      makeDraft({
        eventKey: `kol:${item.source_id}:${item.url}`,
        category: 'kol_commentary',
        priority: 60,
        title: `${item.source_name}: ${item.title}`,
        text: `${hook}\n\n${tags}\n${proxyUrl}`,
        sourceUrl: item.url,
        ogImageUrl: null,
        detectedAt: item.published_at,
      })
    );
  }

  // 6. Live Leaderboard Recap (always ensures 1 evergreen snapshot post)
  if (topAlwaysFree.length >= 3) {
    const top3Lines = topAlwaysFree
      .slice(0, 3)
      .map(
        (m, idx) =>
          `${idx + 1}. ${m.display_name} (${m.freebench_score?.toFixed(1) ?? '—'}) · ${pickBestProviderLabel(m)}`
      )
      .join('\n');
    const latestStealth = evalList.find((r) => modelById.get(r.canonical_id)?.freebench_score == null);
    const stealthLine = latestStealth
      ? `\nTop stealth FB-Eval: ${modelById.get(latestStealth.canonical_id)?.display_name ?? latestStealth.canonical_id} (${latestStealth.overall_score.toFixed(1)}/100)`
      : '';
    const tags = selectSocialHashtags('leaderboard_recap', top3Lines).join(' ');

    drafts.push(
      makeDraft({
        eventKey: `recap:${new Date().toISOString().slice(0, 10)}`,
        category: 'leaderboard_recap',
        priority: 50,
        title: 'Live Top 3 Always-Free LLMs Recap',
        text: `Best $0/mo LLM APIs right now (live FreeBench rankings):\n\n${top3Lines}${stealthLine}\n\n${tags}\n${siteUrl}`,
        sourceUrl: siteUrl,
        ogImageUrl: `${siteUrl}/opengraph-image`,
        detectedAt: new Date().toISOString(),
      })
    );
  }

  const seen = new Set<string>();
  const deduped: SocialDraft[] = [];
  for (const draft of drafts.sort(
    (a, b) =>
      b.priority - a.priority ||
      Date.parse(b.detectedAt || '0') - Date.parse(a.detectedAt || '0')
  )) {
    if (seen.has(draft.eventKey)) continue;
    seen.add(draft.eventKey);
    deduped.push(draft);
    if (deduped.length >= maxDrafts) break;
  }

  return deduped;
}
