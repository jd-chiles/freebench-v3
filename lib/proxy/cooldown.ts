import {
  GEN2_VIRTUAL_MODELS,
  ReliabilityEngine,
  analyzePrompt,
  classifyFailure,
  computeCooldownMs,
  planCascade,
  type CascadePlan,
  type CascadeStrategy,
  type DetectedTask,
  type PromptAnalysis,
  type ReliabilityPolicy,
  type ScoredCandidate,
} from '@/lib/router';
import type { LeaderboardModel, ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

/**
 * Virtual model aliases exposed on `/v1/models` and accepted by `/v1/chat/completions`
 * and `/v1/messages`. Includes all Gen 1 aliases plus Gen 2 cascade strategy aliases.
 */
export const VIRTUAL_MODEL_TASKS: Readonly<Record<string, string>> = {
  'freebench/auto': 'auto',
  'freebench/fast': 'auto',
  'freebench/verified': 'auto',
  'freebench/quota-saver': 'auto',
  'freebench/agentic-coding': 'agentic-coding',
  'freebench/coding': 'coding',
  'freebench/reasoning': 'reasoning',
  'freebench/math': 'math',
  'freebench/tools': 'tool-calling',
  'freebench/vision': 'vision',
  'freebench/long-context': 'long-context',
};

export interface ProxyRouteOptions {
  requestedModel?: string;
  defaultTask: string;
  configuredProviders: ProviderSlug[];
  alwaysFreeOnly?: boolean;
  zeroTrainingOnly?: boolean;
  toolsOnly?: boolean;
  minContext?: number;
  strategy?: CascadeStrategy;
  openAiBody?: Record<string, unknown>;
  maxCandidates?: number;
}

export interface ProxyRouteCandidate {
  canonicalId: string;
  displayName: string;
  offering: ProviderOffering;
  remainingCooldownMs: number;
  score?: number;
  role?: ScoredCandidate['role'];
  hopTimeoutMs?: number;
}

/**
 * Legacy helper retained for backwards compatibility. Computes cooldown ms using Gen 2
 * failure classification + Retry-After parsing.
 */
export function parseCooldownMs(
  status: number,
  retryAfterHeader: string | null,
  bodyText: string = ''
): number {
  const kind = classifyFailure('openrouter', status, bodyText);
  return computeCooldownMs(kind, 1, retryAfterHeader, bodyText);
}

/**
 * Gen 2 CooldownTracker backed by `ReliabilityEngine`.
 * Preserves Gen 1 method signatures (`markFailure`, `getRemainingCooldownMs`, `isAvailable`,
 * `getActiveCooldowns`) while adding live success/TTFT tracking, rolling success-rate
 * quarantine (<1% elimination), and circuit breaker state.
 */
export class CooldownTracker {
  public readonly engine: ReliabilityEngine;

  constructor(
    now: () => number = Date.now,
    policy: Partial<ReliabilityPolicy> = {}
  ) {
    this.engine = new ReliabilityEngine(policy, now);
  }

  markSuccess(providerSlug: ProviderSlug, modelId: string, ttftMs: number): void {
    this.engine.recordSuccess(providerSlug, modelId, ttftMs);
  }

  markFailure(
    providerSlug: ProviderSlug,
    modelId: string,
    status: number,
    retryAfterHeader: string | null = null,
    bodyText: string = '',
    reason?: string
  ): number {
    const res = this.engine.recordFailure(
      providerSlug,
      modelId,
      status,
      retryAfterHeader,
      bodyText,
      reason
    );
    return res.cooldownMs;
  }

  getRemainingCooldownMs(providerSlug: ProviderSlug, modelId: string): number {
    return this.engine.getEndpointStatus(providerSlug, modelId).remainingCooldownMs;
  }

  isAvailable(providerSlug: ProviderSlug, modelId: string): boolean {
    const st = this.engine.getEndpointStatus(providerSlug, modelId);
    return st.state !== 'OPEN';
  }

  getActiveCooldowns(): Array<{ key: string; remainingMs: number; reason: string }> {
    return this.engine.getActiveCooldowns();
  }
}

/**
 * Plans a full Gen 2 CascadePlan for a live request body (or default synthetic analysis
 * when invoked without a prompt body, e.g. for `/health` or `/v1/models`).
 */
export function buildGen2CascadePlan(
  models: LeaderboardModel[],
  options: ProxyRouteOptions,
  cooldowns: CooldownTracker
): CascadePlan {
  const virtualTask = GEN2_VIRTUAL_MODELS[options.requestedModel ?? 'freebench/auto']?.task;
  const fallbackTask: DetectedTask =
    virtualTask && virtualTask !== 'auto'
      ? virtualTask
      : ((options.defaultTask as DetectedTask | undefined) ?? 'agentic-coding');

  const analysis: PromptAnalysis = options.openAiBody
    ? analyzePrompt(options.openAiBody)
    : {
        task: fallbackTask,
        secondaryTask: null,
        complexity: 'standard',
        confidence: 0.7,
        estimatedInputTokens: 512,
        estimatedOutputTokens: 1024,
        requiredContextWindow: Math.max(options.minContext ?? 0, 2048),
        requiresVision: false,
        requiresTools: Boolean(options.toolsOnly),
        requiresJsonMode: false,
        isMultiTurn: false,
        turnCount: 1,
        signals: ['static_inspection'],
      };

  return planCascade(
    options.configuredProviders.length ? models : [],
    analysis,
    {
      requestedModel: options.requestedModel,
      defaultTask: options.defaultTask,
      strategy: options.strategy,
      configuredProviders: options.configuredProviders,
      alwaysFreeOnly: options.alwaysFreeOnly,
      zeroTrainingOnly: options.zeroTrainingOnly,
      toolsOnly: options.toolsOnly,
      minContext: options.minContext,
      maxCandidates: options.maxCandidates ?? 8,
      directApiOnly: true,
    },
    cooldowns.engine
  );
}

/**
 * Backwards-compatible wrapper returning `ProxyRouteCandidate[]` powered by the Gen 2
 * dead-model quarantine, multi-factor scorer, and provider/family-diverse cascade planner.
 */
export function buildProxyRouteChain(
  models: LeaderboardModel[],
  options: ProxyRouteOptions,
  cooldowns: CooldownTracker
): ProxyRouteCandidate[] {
  if (options.configuredProviders.length === 0) return [];
  const plan = buildGen2CascadePlan(models, options, cooldowns);
  const healthy: ProxyRouteCandidate[] = plan.candidates.map((c) => ({
    canonicalId: c.canonicalId,
    displayName: c.displayName,
    offering: c.offering,
    remainingCooldownMs: c.remainingCooldownMs,
    score: c.scores.total,
    role: c.role,
    hopTimeoutMs: c.hopTimeoutMs,
  }));

  // Preserve backwards-compatible fallback ordering: temporarily cooled endpoints
  // (never catalog-dead <1% models) are appended at the back sorted by shortest remaining cooldown.
  const cooledReasons = plan.prunedReasons
    .filter((r) => (r.source === 'runtime_circuit' || r.source === 'provider_cooldown') && (r.remainingMs ?? 0) > 0)
    .sort((a, b) => (a.remainingMs ?? 0) - (b.remainingMs ?? 0));

  if (cooledReasons.length === 0) return healthy;

  const seenKeys = new Set(healthy.map((c) => `${c.offering.provider_slug}:${c.offering.provider_model_id}`));
  const cooledCandidates: ProxyRouteCandidate[] = [];

  for (const reason of cooledReasons) {
    if (seenKeys.has(reason.key)) continue;
    for (const model of models) {
      const offering = model.providers.find(
        (o) =>
          o.provider_slug === reason.providerSlug &&
          o.provider_model_id === reason.providerModelId
      );
      if (offering) {
        seenKeys.add(reason.key);
        cooledCandidates.push({
          canonicalId: model.canonical_id,
          displayName: model.display_name,
          offering,
          remainingCooldownMs: reason.remainingMs ?? 0,
          score: 0,
          role: 'fallback',
          hopTimeoutMs: 25_000,
        });
        break;
      }
    }
  }

  return [...healthy, ...cooledCandidates];
}
