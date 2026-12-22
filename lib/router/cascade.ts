import { computeSessionViability } from '@/lib/providers/limits';
import { getProvidersConfig } from '@/lib/providers/types';
import type { LeaderboardModel, ProviderOffering, ProviderSlug } from '@/lib/supabase/types';
import type { ComplexityTier, DetectedTask, PromptAnalysis } from './prompt-analyzer';
import {
  ReliabilityEngine,
  endpointKey,
  type QuarantineReason,
  type ReliabilityPolicy,
} from './reliability';

/**
 * FreeBench Gen 2 Auto Router — Dynamic Multi-Factor Scoring, Model Combinations & Cascade Planner
 *
 * Replaces Gen 1's static model-by-model list with:
 *  1. Dynamic task- and complexity-aware multi-factor scoring (quality, reliability, speed,
 *     free-tier quota headroom, and context fit).
 *  2. Hard dead-model pruning via ReliabilityEngine (never calls <1% working endpoints).
 *  3. Provider- and family-diverse cascade interleaving so correlated provider outages or
 *     model-family quirks never waste failover hops.
 *  4. Rebuilt cascade strategies:
 *     - `speed-quota-saver`: routes trivial/simple prompts to fast, high-RPD endpoints to
 *       preserve scarce frontier quotas.
 *     - `diverse-failover`: quality-led, strictly provider- & family-interleaved failover.
 *     - `frontier-escalation`: pairs top frontier primary + cross-family frontier backup +
 *       high-viability workhorse safety net.
 *     - `hedged-fast`: staggered dual-provider race for latency-critical requests.
 *     - `verify-cascade`: 2-stage drafter -> cross-family frontier verifier combination.
 */

export type CascadeStrategy =
  | 'adaptive'
  | 'speed-quota-saver'
  | 'diverse-failover'
  | 'frontier-escalation'
  | 'hedged-fast'
  | 'verify-cascade';

export type ResolvedCascadeStrategy = Exclude<CascadeStrategy, 'adaptive'>;

export interface ScoreBreakdown {
  total: number;
  quality: number;
  reliability: number;
  speed: number;
  quotaHeadroom: number;
  contextFit: number;
}

export interface ScoredCandidate {
  canonicalId: string;
  displayName: string;
  family: string;
  model: LeaderboardModel;
  offering: ProviderOffering;
  scores: ScoreBreakdown;
  role: 'primary' | 'secondary_diverse' | 'workhorse_safety' | 'drafter' | 'verifier' | 'fallback';
  /** Per-hop connect/TTFT deadline (ms) — tighter on early hops so hung endpoints fail fast */
  hopTimeoutMs: number;
  remainingCooldownMs: number;
}

export interface CascadePlan {
  strategy: ResolvedCascadeStrategy;
  analysis: PromptAnalysis;
  candidates: ScoredCandidate[];
  /** Optional 2-stage verify-cascade pairing (drafter + distinct-family frontier verifier) */
  verifyPair?: {
    drafter: ScoredCandidate;
    verifier: ScoredCandidate;
  };
  /** Stagger delay (ms) before firing hedge candidate #2 when strategy === 'hedged-fast' */
  hedgeDelayMs?: number;
  prunedCount: number;
  prunedReasons: QuarantineReason[];
  totalEvaluated: number;
}

export interface PlanCascadeOptions {
  requestedModel?: string;
  defaultTask?: string;
  strategy?: CascadeStrategy;
  configuredProviders: ProviderSlug[];
  alwaysFreeOnly?: boolean;
  zeroTrainingOnly?: boolean;
  toolsOnly?: boolean;
  minContext?: number;
  maxCandidates?: number;
  directApiOnly?: boolean;
  policyOverride?: Partial<ReliabilityPolicy>;
}

export const GEN2_VIRTUAL_MODELS: Readonly<
  Record<string, { task?: DetectedTask | 'auto'; strategy?: CascadeStrategy }>
> = {
  'freebench/auto': { task: 'auto', strategy: 'adaptive' },
  'freebench/fast': { task: 'auto', strategy: 'hedged-fast' },
  'freebench/verified': { task: 'auto', strategy: 'verify-cascade' },
  'freebench/quota-saver': { task: 'auto', strategy: 'speed-quota-saver' },
  'freebench/agentic-coding': { task: 'agentic-coding', strategy: 'frontier-escalation' },
  'freebench/coding': { task: 'coding', strategy: 'diverse-failover' },
  'freebench/reasoning': { task: 'reasoning', strategy: 'frontier-escalation' },
  'freebench/math': { task: 'math', strategy: 'frontier-escalation' },
  'freebench/tools': { task: 'tool-calling', strategy: 'diverse-failover' },
  'freebench/vision': { task: 'vision', strategy: 'diverse-failover' },
  'freebench/long-context': { task: 'long-context', strategy: 'diverse-failover' },
  'freebench/general-chat': { task: 'general-chat', strategy: 'speed-quota-saver' },
};

interface ScoringWeights {
  quality: number;
  reliability: number;
  speed: number;
  quotaHeadroom: number;
  contextFit: number;
}

function getWeightsForProfile(
  complexity: ComplexityTier,
  strategy: ResolvedCascadeStrategy
): ScoringWeights {
  if (strategy === 'speed-quota-saver' || complexity === 'trivial') {
    return {
      quality: 0.2,
      reliability: 0.3,
      speed: 0.28,
      quotaHeadroom: 0.17,
      contextFit: 0.05,
    };
  }

  if (strategy === 'hedged-fast') {
    return {
      quality: 0.32,
      reliability: 0.28,
      speed: 0.25,
      quotaHeadroom: 0.1,
      contextFit: 0.05,
    };
  }

  if (strategy === 'frontier-escalation' || complexity === 'frontier') {
    return {
      quality: 0.5,
      reliability: 0.26,
      speed: 0.08,
      quotaHeadroom: 0.08,
      contextFit: 0.08,
    };
  }

  if (complexity === 'complex') {
    return {
      quality: 0.44,
      reliability: 0.28,
      speed: 0.1,
      quotaHeadroom: 0.1,
      contextFit: 0.08,
    };
  }

  // standard
  return {
    quality: 0.35,
    reliability: 0.28,
    speed: 0.17,
    quotaHeadroom: 0.14,
    contextFit: 0.06,
  };
}

/**
 * Extracts the best task-specific quality score (0..100) for a model, blending
 * FreeBench's own live eval pillars (`fb_eval_*`) with benchmark scores.
 */
export function getModelTaskQualityScore(model: LeaderboardModel, task: DetectedTask): number {
  const base = model.freebench_score ?? 45;

  switch (task) {
    case 'agentic-coding': {
      const primary = model.agentic_coding_score ?? model.swebench_verified ?? model.livebench_coding ?? base;
      const evalBonus = model.fb_eval_coding != null && model.fb_eval_tools != null
        ? (model.fb_eval_coding + model.fb_eval_tools) / 2
        : null;
      return evalBonus != null ? primary * 0.75 + evalBonus * 0.25 : primary;
    }
    case 'coding': {
      const primary = model.livebench_coding ?? model.aider_polyglot ?? model.agentic_coding_score ?? base;
      return model.fb_eval_coding != null ? primary * 0.75 + model.fb_eval_coding * 0.25 : primary;
    }
    case 'reasoning': {
      const primary = model.livebench_reasoning ?? model.eci_score ?? base;
      return model.fb_eval_reasoning != null ? primary * 0.75 + model.fb_eval_reasoning * 0.25 : primary;
    }
    case 'math':
      return model.livebench_math ?? model.livebench_reasoning ?? base;
    case 'tool-calling': {
      const primary = model.bfcl_overall ?? model.agentic_coding_score ?? base;
      return model.fb_eval_tools != null ? primary * 0.7 + model.fb_eval_tools * 0.3 : primary;
    }
    case 'vision': {
      if (!model.supports_vision) return 0;
      const visionBase = Math.max(base, 50);
      const codingHint = model.livebench_coding ?? model.freebench_score ?? visionBase;
      return Math.min(100, visionBase * 0.75 + codingHint * 0.25);
    }
    case 'long-context': {
      const ctx = model.context_window ?? 0;
      const ctxBonus = ctx >= 500_000 ? 15 : ctx >= 200_000 ? 10 : ctx >= 128_000 ? 6 : 0;
      return Math.min(100, base + ctxBonus);
    }
    case 'general-chat':
    default:
      return model.livebench_if != null ? base * 0.75 + model.livebench_if * 0.25 : base;
  }
}

function computeSpeedScore(
  offering: ProviderOffering,
  ewmaTtftMs: number | null
): number {
  const effectiveTtft = ewmaTtftMs ?? offering.ttft_ms ?? 2_200;
  // 200ms -> 100, 1500ms -> ~82, 5000ms -> ~45, 15000ms -> 5
  const ttftScore = Math.max(0, Math.min(100, 105 - (effectiveTtft / 150)));

  const tps = offering.tokens_per_sec ?? null;
  if (tps != null && tps > 0) {
    // 150+ tok/s (Cerebras/Groq) -> 100, 50 tok/s -> 65, 15 tok/s -> 25
    const tpsScore = Math.max(10, Math.min(100, (tps / 140) * 100));
    return ttftScore * 0.6 + tpsScore * 0.4;
  }
  return ttftScore;
}

function computeQuotaHeadroomScore(offering: ProviderOffering): number {
  const viability = computeSessionViability(offering);
  let score =
    viability.level === 'full_agent' ? 80 : viability.level === 'short_tasks' ? 55 : 25;

  if (offering.tier_type === 'always_free') score += 12;
  if (!offering.trains_on_data) score += 8;

  // Reward high RPD / RPM headroom
  if (offering.rpd_int != null) {
    if (offering.rpd_int >= 1000) score += 10;
    else if (offering.rpd_int >= 200) score += 5;
    else if (offering.rpd_int <= 25) score -= 18;
  }
  if (offering.rpm_int != null && offering.rpm_int <= 3) {
    score -= 12;
  }

  // Penalize active 429 pressure
  const reports24h = offering.rate_limit_reports_24h ?? 0;
  score -= Math.min(35, reports24h * 4);

  return Math.max(0, Math.min(100, score));
}

function computeContextFitScore(
  effectiveContext: number | null,
  requiredContextWindow: number,
  complexity: ComplexityTier
): number {
  if (effectiveContext == null || effectiveContext <= 0) return 50;
  if (effectiveContext < requiredContextWindow) return 0;

  const ratio = effectiveContext / Math.max(1, requiredContextWindow);
  if (complexity === 'trivial' && effectiveContext >= 500_000) {
    // Slight nudge not to waste scarce 1M-context frontier models on "hi"
    return 72;
  }
  if (ratio >= 2.0) return 100;
  if (ratio >= 1.25) return 85;
  return 65;
}

function resolveStrategy(
  requestedStrategy: CascadeStrategy | undefined,
  analysis: PromptAnalysis
): ResolvedCascadeStrategy {
  if (requestedStrategy && requestedStrategy !== 'adaptive') {
    return requestedStrategy;
  }
  if (analysis.complexity === 'trivial') {
    return 'speed-quota-saver';
  }
  if (
    analysis.complexity === 'frontier' ||
    analysis.task === 'agentic-coding' ||
    analysis.task === 'reasoning' ||
    analysis.task === 'math'
  ) {
    return 'frontier-escalation';
  }
  return 'diverse-failover';
}

function normalizeFamily(model: LeaderboardModel): string {
  if (model.family?.trim()) return model.family.trim().toLowerCase();
  const prefix = model.canonical_id.split('-')[0];
  return (prefix || model.canonical_id).toLowerCase();
}

function computeHopTimeoutMs(
  index: number,
  complexity: ComplexityTier,
  strategy: ResolvedCascadeStrategy
): number {
  if (strategy === 'speed-quota-saver' || complexity === 'trivial') {
    return index === 0 ? 12_000 : 18_000;
  }
  if (strategy === 'hedged-fast') {
    return index <= 1 ? 15_000 : 25_000;
  }
  if (complexity === 'frontier') {
    return index === 0 ? 30_000 : 35_000;
  }
  return index === 0 ? 20_000 : 28_000;
}

/**
 * Interleaves scored candidates to maximize provider diversity and model-family diversity
 * across the top cascade hops, eliminating correlated failures.
 */
function assembleDiverseCascade(
  ranked: ScoredCandidate[],
  strategy: ResolvedCascadeStrategy,
  complexity: ComplexityTier,
  maxCandidates: number
): ScoredCandidate[] {
  if (ranked.length === 0) return [];

  const selected: ScoredCandidate[] = [];
  const usedKeys = new Set<string>();
  const usedProviders = new Set<ProviderSlug>();
  const usedFamilies = new Set<string>();

  const pushCandidate = (
    c: ScoredCandidate,
    role: ScoredCandidate['role']
  ) => {
    const key = endpointKey(c.offering.provider_slug, c.offering.provider_model_id);
    if (usedKeys.has(key)) return;
    usedKeys.add(key);
    usedProviders.add(c.offering.provider_slug);
    usedFamilies.add(c.family);
    selected.push({
      ...c,
      role,
      hopTimeoutMs: computeHopTimeoutMs(selected.length, complexity, strategy),
    });
  };

  // Hop 0: Highest composite-scored candidate
  pushCandidate(ranked[0]!, 'primary');

  // Hop 1: Best candidate on a DIFFERENT provider AND DIFFERENT model family
  // (avoids correlated provider outages and model-specific refusals/quirks)
  const crossProviderAndFamily = ranked.find(
    (c) =>
      !usedKeys.has(endpointKey(c.offering.provider_slug, c.offering.provider_model_id)) &&
      !usedProviders.has(c.offering.provider_slug) &&
      !usedFamilies.has(c.family)
  );
  if (crossProviderAndFamily && selected.length < maxCandidates) {
    pushCandidate(crossProviderAndFamily, 'secondary_diverse');
  }

  // Hop 2 (for frontier-escalation): High-reliability, high-quota workhorse safety net
  // on a distinct provider with a minimum quality floor so frontier prompts stay capable.
  if (strategy === 'frontier-escalation' && selected.length < maxCandidates) {
    const qualityFloor = Math.max(45, (ranked[0]?.scores.quality ?? 0) - 20);
    const workhorse = [...ranked]
      .filter(
        (c) =>
          !usedKeys.has(endpointKey(c.offering.provider_slug, c.offering.provider_model_id)) &&
          !usedProviders.has(c.offering.provider_slug) &&
          c.scores.quality >= qualityFloor
      )
      .sort(
        (a, b) =>
          b.scores.reliability * 0.55 +
          b.scores.quotaHeadroom * 0.35 +
          b.scores.quality * 0.1 -
          (a.scores.reliability * 0.55 +
            a.scores.quotaHeadroom * 0.35 +
            a.scores.quality * 0.1)
      )[0];
    if (workhorse) {
      pushCandidate(workhorse, 'workhorse_safety');
    }
  }

  // Fill remaining hops preferring unused providers first
  for (const c of ranked) {
    if (selected.length >= maxCandidates) break;
    const key = endpointKey(c.offering.provider_slug, c.offering.provider_model_id);
    if (usedKeys.has(key) || usedProviders.has(c.offering.provider_slug)) continue;
    pushCandidate(c, 'fallback');
  }

  // Final pass: allow additional models on already-used providers (different canonical models)
  for (const c of ranked) {
    if (selected.length >= maxCandidates) break;
    const key = endpointKey(c.offering.provider_slug, c.offering.provider_model_id);
    if (usedKeys.has(key)) continue;
    pushCandidate(c, 'fallback');
  }

  return selected;
}

/**
 * Builds a 2-stage verify-cascade pair (fast strong drafter + distinct-family frontier verifier).
 */
function buildVerifyPair(
  ranked: ScoredCandidate[]
): { drafter: ScoredCandidate; verifier: ScoredCandidate } | undefined {
  if (ranked.length < 2) return undefined;

  // Verifier: highest quality + reliability frontier model
  const verifier = [...ranked].sort(
    (a, b) =>
      b.scores.quality * 0.7 + b.scores.reliability * 0.3 -
      (a.scores.quality * 0.7 + a.scores.reliability * 0.3)
  )[0]!;

  // Drafter: fastest high-reliability model from a DIFFERENT provider & family
  const qualityFloor = Math.max(40, verifier.scores.quality - 25);
  const drafterSort = (a: ScoredCandidate, b: ScoredCandidate) =>
    b.scores.speed * 0.45 + b.scores.reliability * 0.35 + b.scores.quality * 0.2 -
    (a.scores.speed * 0.45 + a.scores.reliability * 0.35 + a.scores.quality * 0.2);

  const baseEligible = ranked.filter(
    (c) =>
      endpointKey(c.offering.provider_slug, c.offering.provider_model_id) !==
        endpointKey(verifier.offering.provider_slug, verifier.offering.provider_model_id) &&
      c.scores.quality >= qualityFloor
  );

  const drafter =
    baseEligible
      .filter(
        (c) =>
          c.offering.provider_slug !== verifier.offering.provider_slug &&
          c.family !== verifier.family
      )
      .sort(drafterSort)[0] ??
    baseEligible
      .filter((c) => c.offering.provider_slug !== verifier.offering.provider_slug)
      .sort(drafterSort)[0] ??
    baseEligible.filter((c) => c.family !== verifier.family).sort(drafterSort)[0];

  if (!drafter) return undefined;

  return {
    drafter: { ...drafter, role: 'drafter', hopTimeoutMs: 18_000 },
    verifier: { ...verifier, role: 'verifier', hopTimeoutMs: 32_000 },
  };
}

/**
 * Plans the optimal Gen 2 dynamic model cascade for a live prompt + catalog + reliability state.
 */
export function planCascade(
  models: LeaderboardModel[],
  analysis: PromptAnalysis,
  options: PlanCascadeOptions,
  reliability: ReliabilityEngine
): CascadePlan {
  const providersConfig = getProvidersConfig();
  const configuredSet = new Set<ProviderSlug>(options.configuredProviders);
  const directApiOnly = options.directApiOnly ?? true;
  const maxCandidates = Math.max(1, options.maxCandidates ?? 6);

  const requested = (options.requestedModel ?? 'freebench/auto').trim();
  const virtualSpec = GEN2_VIRTUAL_MODELS[requested];

  // Determine effective task and strategy
  const effectiveTask: DetectedTask =
    virtualSpec?.task && virtualSpec.task !== 'auto'
      ? virtualSpec.task
      : analysis.task;

  const effectiveAnalysis: PromptAnalysis =
    effectiveTask === analysis.task ? analysis : { ...analysis, task: effectiveTask };

  const strategy = resolveStrategy(
    options.strategy ?? virtualSpec?.strategy,
    effectiveAnalysis
  );
  const weights = getWeightsForProfile(effectiveAnalysis.complexity, strategy);

  // If user requested a specific canonical model ID (not a virtual alias), filter to it
  const explicitCanonicalId = !virtualSpec
    ? requested.replace(/^freebench\//, '')
    : null;

  const explicitMinContext = options.minContext ?? 0;
  const minRequiredContext = Math.max(explicitMinContext, effectiveAnalysis.requiredContextWindow);
  const needsTools = Boolean(options.toolsOnly || effectiveAnalysis.requiresTools);
  const needsVision = effectiveAnalysis.requiresVision;

  const prunedReasons: QuarantineReason[] = [];
  const scored: ScoredCandidate[] = [];
  let totalEvaluated = 0;

  const evaluatePool = (strictCanonical: string | null) => {
    for (const model of models) {
      if (strictCanonical && model.canonical_id !== strictCanonical) continue;

      // Model-level hard capability checks
      if (needsVision && model.supports_vision !== true) continue;
      if (needsTools && model.supports_tools === false) continue;

      const quality = getModelTaskQualityScore(model, effectiveTask);
      const family = normalizeFamily(model);

      for (const offering of model.providers) {
        if (configuredSet.size > 0 && !configuredSet.has(offering.provider_slug)) continue;

        const cfg = providersConfig[offering.provider_slug];
        if (!cfg) continue;
        if (directApiOnly && cfg.access_mode === 'harness_only') continue;
        if (options.alwaysFreeOnly !== false && offering.tier_type !== 'always_free') continue;
        if (options.zeroTrainingOnly && offering.trains_on_data) continue;

        // Offering-level hard capability checks
        if (needsVision && offering.supports_vision === false) continue;
        if (needsTools && offering.supports_tools === false) continue;

        const effectiveContext = offering.context_window ?? model.context_window;
        if (effectiveContext == null || !Number.isFinite(effectiveContext) || effectiveContext <= 0) {
          if (explicitMinContext > 0) continue;
        } else if (effectiveContext < minRequiredContext) {
          continue;
        }

        totalEvaluated += 1;

        // Hard Dead-Model Quarantine & Circuit Breaker Gate
        const quarantine = reliability.checkEligibility(
          model,
          offering,
          needsTools,
          minRequiredContext,
          options.policyOverride
        );
        if (quarantine) {
          prunedReasons.push(quarantine);
          continue;
        }

        const status = reliability.getEndpointStatus(
          offering.provider_slug,
          offering.provider_model_id
        );
        const reliabilityScore = reliability.computeReliabilityScore(offering);
        const speedScore = computeSpeedScore(offering, status.ewmaTtftMs);
        const quotaScore = computeQuotaHeadroomScore(offering);
        const contextFit = computeContextFitScore(
          effectiveContext,
          minRequiredContext,
          effectiveAnalysis.complexity
        );

        // Verified tool support & structured-output bonuses
        const toolVerifiedBonus =
          needsTools && (offering.supports_tools === true || model.supports_tools === true)
            ? 4
            : 0;
        const jsonBonus = effectiveAnalysis.requiresJsonMode
          ? ((model.livebench_if ?? 60) / 100) * 4
          : 0;

        const total =
          quality * weights.quality +
          reliabilityScore * weights.reliability +
          speedScore * weights.speed +
          quotaScore * weights.quotaHeadroom +
          contextFit * weights.contextFit +
          toolVerifiedBonus +
          jsonBonus;

        scored.push({
          canonicalId: model.canonical_id,
          displayName: model.display_name,
          family,
          model,
          offering,
          scores: {
            total: Number(total.toFixed(2)),
            quality: Number(quality.toFixed(1)),
            reliability: Number(reliabilityScore.toFixed(1)),
            speed: Number(speedScore.toFixed(1)),
            quotaHeadroom: Number(quotaScore.toFixed(1)),
            contextFit: Number(contextFit.toFixed(1)),
          },
          role: 'fallback',
          hopTimeoutMs: 25_000,
          remainingCooldownMs: status.remainingCooldownMs,
        });
      }
    }
  };

  evaluatePool(explicitCanonicalId);

  // If explicit canonical model had zero healthy routes, fall back to dynamic pool
  if (explicitCanonicalId && scored.length === 0) {
    evaluatePool(null);
  }

  scored.sort((a, b) => {
    if (b.scores.total !== a.scores.total) return b.scores.total - a.scores.total;
    if (b.scores.reliability !== a.scores.reliability) {
      return b.scores.reliability - a.scores.reliability;
    }
    return b.scores.quality - a.scores.quality;
  });

  const candidates = assembleDiverseCascade(
    scored,
    strategy,
    effectiveAnalysis.complexity,
    maxCandidates
  );

  const plan: CascadePlan = {
    strategy,
    analysis: effectiveAnalysis,
    candidates,
    prunedCount: prunedReasons.length,
    prunedReasons,
    totalEvaluated,
  };

  if (strategy === 'hedged-fast' && candidates.length >= 2) {
    const hop0 = candidates[0]!;
    const hop0Status = reliability.getEndpointStatus(
      hop0.offering.provider_slug,
      hop0.offering.provider_model_id
    );
    const hop0Ttft = hop0Status.ewmaTtftMs ?? hop0.offering.ttft_ms ?? 1_500;
    plan.hedgeDelayMs = Math.min(4_000, Math.max(800, Math.round(hop0Ttft * 1.5)));
  }

  if (strategy === 'verify-cascade') {
    plan.verifyPair = buildVerifyPair(scored);
  }

  return plan;
}
