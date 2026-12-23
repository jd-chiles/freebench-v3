import { filterModelsForTask } from '@/lib/data/task-filter';
import {
  computeSessionViability,
  resolveEffectiveLimits,
  sortProviderOfferings,
  type SessionViabilityLevel,
} from '@/lib/providers/limits';
import { getProvidersConfig } from '@/lib/providers/types';
import {
  DEFAULT_RELIABILITY_POLICY,
  ReliabilityEngine,
  analyzePrompt,
  evaluateCatalogViability,
  planCascade,
  type CascadeStrategy,
  type PromptAnalysis,
  type QuarantineReason,
  type ScoreBreakdown,
  type ScoredCandidate,
} from '@/lib/router';
import type {
  AccessMode,
  FreeTierType,
  LeaderboardModel,
  ProviderOffering,
  ProviderSlug,
} from '@/lib/supabase/types';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

/** Module-level shared reliability engine so warm serverless invocations retain runtime state. */
const sharedApiReliability = new ReliabilityEngine();

export interface RoutedEndpoint {
  canonical_id: string;
  display_name: string;
  score: number | null;
  gen2_score?: number;
  score_breakdown?: ScoreBreakdown;
  role?: ScoredCandidate['role'];
  hop_timeout_ms?: number;
  context_window: number | null;
  provider_slug: ProviderSlug;
  provider_model_id: string;
  base_url: string;
  env_var: string;
  openai_compatible: boolean;
  access_mode: AccessMode;
  harness_name: string | null;
  tier_type: FreeTierType;
  trains_on_data: boolean;
  rpm_limit: string;
  rpd_limit: string;
  uptime_7d: number | null;
  ttft_ms: number | null;
  rate_limit_reports_24h: number;
  session_viability: SessionViabilityLevel;
}

export interface RouteSelectionResponse {
  router_version: 2;
  task: string;
  strategy: string;
  analysis?: PromptAnalysis;
  recommended: RoutedEndpoint | null;
  fallbacks: RoutedEndpoint[];
  verify_pair?: {
    drafter: RoutedEndpoint;
    verifier: RoutedEndpoint;
  };
  hedge_delay_ms?: number;
  pruned_dead_count: number;
  pruned_sample?: QuarantineReason[];
  count: number;
  generated_at: string;
}

export interface DynamicRouteRequestBody {
  messages: unknown[];
  tools?: unknown[];
  tool_choice?: unknown;
  response_format?: Record<string, unknown>;
  max_tokens?: number;
  model?: string;
  strategy?: CascadeStrategy;
  providers?: ProviderSlug[];
  always_free?: boolean;
  include_trial_credit?: boolean;
  direct_api?: boolean;
  zero_training?: boolean;
  tools_only?: boolean;
  min_context?: number;
  min_uptime_7d?: number;
  max_candidates?: number;
}

function isTruthyParam(value: string | null): boolean {
  return value === '1' || value === 'true';
}

function getEffectiveBaseUrl(slug: ProviderSlug, configuredBaseUrl: string): string {
  if (slug === 'cloudflare') {
    return 'https://api.cloudflare.com/client/v4/accounts/<YOUR_CLOUDFLARE_ACCOUNT_ID>/ai/v1';
  }
  return configuredBaseUrl;
}

function getTaskScoreValue(model: LeaderboardModel, task: string): number | null {
  switch (task) {
    case 'agentic-coding':
      return model.agentic_coding_score ?? model.freebench_score;
    case 'coding':
      return model.livebench_coding ?? model.freebench_score;
    case 'reasoning':
      return model.livebench_reasoning ?? model.freebench_score;
    case 'math':
      return model.livebench_math ?? model.freebench_score;
    case 'tool-calling':
      return model.bfcl_overall ?? model.freebench_score;
    default:
      return model.freebench_score;
  }
}

function buildRoutedEndpoint(
  model: LeaderboardModel,
  offering: ProviderOffering,
  task: string,
  scored?: ScoredCandidate
): RoutedEndpoint {
  const cfg = getProvidersConfig()[offering.provider_slug];
  const limits = resolveEffectiveLimits(offering);
  const viability = computeSessionViability(offering);

  return {
    canonical_id: model.canonical_id,
    display_name: model.display_name,
    score: getTaskScoreValue(model, task),
    gen2_score: scored?.scores.total,
    score_breakdown: scored?.scores,
    role: scored?.role,
    hop_timeout_ms: scored?.hopTimeoutMs,
    context_window: offering.context_window ?? model.context_window,
    provider_slug: offering.provider_slug,
    provider_model_id: offering.provider_model_id,
    base_url: getEffectiveBaseUrl(offering.provider_slug, cfg.api_base_url),
    env_var: cfg.env_var,
    openai_compatible: cfg.openai_compatible,
    access_mode: cfg.access_mode,
    harness_name: cfg.harness_name ?? null,
    tier_type: offering.tier_type,
    trains_on_data: offering.trains_on_data,
    rpm_limit: limits.rpmLabel,
    rpd_limit: limits.rpdLabel,
    uptime_7d: offering.uptime_7d ?? null,
    ttft_ms: offering.ttft_ms ?? null,
    rate_limit_reports_24h: offering.rate_limit_reports_24h ?? 0,
    session_viability: viability.level,
  };
}

/**
 * Filters leaderboard models via URL query parameters for `/api/v1/models` and `/api/v1/route`.
 * Gen 2 upgrade: by default prunes dead / <15% 7-day uptime endpoints (eliminating <1%
 * working models) unless `include_unhealthy=1` is explicitly passed.
 */
export function filterApiModels(
  models: LeaderboardModel[],
  params: URLSearchParams
): LeaderboardModel[] {
  const task = params.get('task')?.trim() || '';
  const alwaysFree = isTruthyParam(params.get('always_free'));
  const directApi = isTruthyParam(params.get('direct_api'));
  const zeroTraining = isTruthyParam(params.get('zero_training'));
  const tools = isTruthyParam(params.get('tools'));
  const vision = isTruthyParam(params.get('vision'));
  const openWeights = isTruthyParam(params.get('open_weights'));
  const includeUnhealthy = isTruthyParam(params.get('include_unhealthy'));
  const minContext = Number(params.get('min_context') ?? '0');
  const minUptimeParam = Number(params.get('min_uptime') ?? '');
  const minUptime7dPct =
    Number.isFinite(minUptimeParam) && minUptimeParam > 0
      ? minUptimeParam
      : DEFAULT_RELIABILITY_POLICY.minUptime7dPct;

  const query = params.get('q')?.trim().toLowerCase() ?? '';
  const providerRaw = params.get('provider')?.trim() ?? '';
  const providersConfig = getProvidersConfig();
  const validProviderSet = new Set(Object.keys(providersConfig));
  const requestedProviders = providerRaw
    ? providerRaw.split(',').map((s) => s.trim())
    : null;
  const hasInvalidProvider = requestedProviders?.some((provider) => !validProviderSet.has(provider)) ?? false;
  const providerFilter = providerRaw
    ? new Set(requestedProviders)
    : null;

  const baseList = task ? filterModelsForTask(models, task) : [...models];

  const filtered = (hasInvalidProvider ? [] : baseList)
    .map((model) => {
      const matchingProviders = sortProviderOfferings(
        model.providers.filter((p) => {
          if (alwaysFree && p.tier_type !== 'always_free') return false;
          if (directApi && providersConfig[p.provider_slug]?.access_mode === 'harness_only') {
            return false;
          }
          if (zeroTraining && p.trains_on_data) return false;
          if (Number.isFinite(minContext) && minContext > 0 &&
            (p.context_window ?? model.context_window ?? 0) < minContext) {
            return false;
          }
          if (providerFilter && providerFilter.size > 0 && !providerFilter.has(p.provider_slug)) {
            return false;
          }
          if (!includeUnhealthy) {
            const deadReason = evaluateCatalogViability(model, p, {
              ...DEFAULT_RELIABILITY_POLICY,
              minUptime7dPct,
            });
            if (deadReason) return false;
          }
          return true;
        })
      );

      return {
        ...model,
        providers: matchingProviders,
        active_provider_count: matchingProviders.length,
      };
    })
    .filter((model) => {
      if (model.providers.length === 0) return false;
      if (tools && model.supports_tools !== true) return false;
      if (vision && model.supports_vision !== true) return false;
      if (openWeights && model.is_open_weights !== true) return false;
      if (query) {
        const hay = [
          model.canonical_id,
          model.display_name,
          model.family ?? '',
          ...model.providers.map((p) => `${p.provider_slug} ${p.provider_model_id}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

  const rawLimit = params.get('limit');
  if (rawLimit !== null) {
    const parsedLimit = Number(rawLimit);
    if (Number.isFinite(parsedLimit) && parsedLimit >= 1) {
      return filtered.slice(0, Math.min(100, Math.floor(parsedLimit)));
    }
  }

  return filtered;
}

const VALID_DETECTED_TASKS = new Set<PromptAnalysis['task']>([
  'agentic-coding',
  'coding',
  'reasoning',
  'math',
  'tool-calling',
  'vision',
  'long-context',
  'general-chat',
]);

const VALID_CASCADE_STRATEGIES = new Set<CascadeStrategy>([
  'adaptive',
  'speed-quota-saver',
  'diverse-failover',
  'frontier-escalation',
  'hedged-fast',
  'verify-cascade',
]);

function normalizeTaskParam(raw: string | null): PromptAnalysis['task'] {
  const trimmed = raw?.trim() as PromptAnalysis['task'] | undefined;
  return trimmed && VALID_DETECTED_TASKS.has(trimmed) ? trimmed : 'agentic-coding';
}

function normalizeStrategyParam(raw: string | null | undefined): CascadeStrategy {
  const trimmed = raw?.trim() as CascadeStrategy | undefined;
  return trimmed && VALID_CASCADE_STRATEGIES.has(trimmed) ? trimmed : 'adaptive';
}

/**
 * Selects the optimal primary free endpoint and provider-/family-diverse cascade fallbacks
 * for `GET /api/v1/route` using the Gen 2 scorer and dead-model quarantine.
 */
export function selectBestRoute(
  models: LeaderboardModel[],
  params: URLSearchParams
): RouteSelectionResponse {
  const task = normalizeTaskParam(params.get('task'));
  const strategyParam = normalizeStrategyParam(params.get('strategy'));
  const providerRaw = params.get('provider')?.trim() ?? '';
  const providersConfig = getProvidersConfig();
  const validProviders = Object.keys(providersConfig) as ProviderSlug[];
  const requestedProviders = providerRaw ? providerRaw.split(',').map((s) => s.trim()) : null;
  const invalidProviderFilter =
    requestedProviders?.some((provider) => !validProviders.includes(provider as ProviderSlug)) ?? false;
  const configuredProviders = requestedProviders
    ? (requestedProviders as ProviderSlug[])
    : validProviders;

  const minUptimeParam = Number(params.get('min_uptime') ?? '');
  const policyOverride =
    Number.isFinite(minUptimeParam) && minUptimeParam > 0
      ? { minUptime7dPct: minUptimeParam }
      : undefined;

  const syntheticAnalysis: PromptAnalysis = {
    task,
    secondaryTask: null,
    complexity: task === 'reasoning' || task === 'math' || task === 'agentic-coding' ? 'complex' : 'standard',
    confidence: 0.85,
    estimatedInputTokens: 512,
    estimatedOutputTokens: 1024,
    requiredContextWindow: Math.max(Number(params.get('min_context') ?? '0') || 0, 2048),
    requiresVision: isTruthyParam(params.get('vision')) || task === 'vision',
    requiresTools: isTruthyParam(params.get('tools')) || task === 'tool-calling',
    requiresJsonMode: false,
    isMultiTurn: false,
    turnCount: 1,
    signals: [`query_task:${task}`],
  };

  const plan = planCascade(
    invalidProviderFilter ? [] : models,
    syntheticAnalysis,
    {
      requestedModel: `freebench/${task}`,
      defaultTask: task,
      strategy: strategyParam,
      configuredProviders,
      alwaysFreeOnly: params.has('always_free')
        ? isTruthyParam(params.get('always_free'))
        : !isTruthyParam(params.get('include_trial_credit')),
      zeroTrainingOnly: isTruthyParam(params.get('zero_training')),
      toolsOnly: isTruthyParam(params.get('tools')),
      minContext: Number(params.get('min_context') ?? '0') || undefined,
      maxCandidates: 5,
      directApiOnly:
        params.get('direct_api') !== '0' && params.get('direct_api') !== 'false',
      policyOverride,
    },
    sharedApiReliability
  );

  if (plan.candidates.length === 0) {
    return {
      router_version: 2,
      task,
      strategy: plan.strategy,
      recommended: null,
      fallbacks: [],
      pruned_dead_count: plan.prunedCount,
      pruned_sample: plan.prunedReasons.slice(0, 10),
      count: 0,
      generated_at: new Date().toISOString(),
    };
  }

  const [primary, ...rest] = plan.candidates;
  const recommended = buildRoutedEndpoint(primary!.model, primary!.offering, task, primary);
  const fallbacks = rest.map((c) => buildRoutedEndpoint(c.model, c.offering, task, c));

  return {
    router_version: 2,
    task,
    strategy: plan.strategy,
    recommended,
    fallbacks,
    verify_pair: plan.verifyPair
      ? {
          drafter: buildRoutedEndpoint(
            plan.verifyPair.drafter.model,
            plan.verifyPair.drafter.offering,
            task,
            plan.verifyPair.drafter
          ),
          verifier: buildRoutedEndpoint(
            plan.verifyPair.verifier.model,
            plan.verifyPair.verifier.offering,
            task,
            plan.verifyPair.verifier
          ),
        }
      : undefined,
    hedge_delay_ms: plan.hedgeDelayMs,
    pruned_dead_count: plan.prunedCount,
    pruned_sample: plan.prunedReasons.slice(0, 10),
    count: 1 + fallbacks.length,
    generated_at: new Date().toISOString(),
  };
}

/**
 * Gen 2 Dynamic Prompt-Aware Route Selector for `POST /api/v1/route`.
 * Inspects the actual prompt/messages/tools payload, removes dead/<1% endpoints,
 * and returns a scored, provider- and family-diverse cascade plan.
 */
export function selectDynamicRoute(
  models: LeaderboardModel[],
  body: DynamicRouteRequestBody
): RouteSelectionResponse {
  const analysis = analyzePrompt(body as unknown as Record<string, unknown>);
  const providersConfig = getProvidersConfig();
  const validProviders = Object.keys(providersConfig) as ProviderSlug[];
  const hasProviderFilter = body.providers !== undefined;
  const requestedProviders = Array.isArray(body.providers) ? body.providers : null;
  const invalidProviderFilter =
    hasProviderFilter &&
    (!requestedProviders ||
      requestedProviders.length === 0 ||
      requestedProviders.some(
        (provider) => typeof provider !== 'string' || !validProviders.includes(provider as ProviderSlug)
      ));
  const configuredProviders = requestedProviders
    ? (requestedProviders as ProviderSlug[])
    : validProviders;

  const policyOverride =
    typeof body.min_uptime_7d === 'number' && Number.isFinite(body.min_uptime_7d)
      ? { minUptime7dPct: body.min_uptime_7d }
      : undefined;

  const plan = planCascade(
    invalidProviderFilter ? [] : models,
    analysis,
    {
      requestedModel: body.model ?? 'freebench/auto',
      defaultTask: analysis.task,
      strategy: normalizeStrategyParam(body.strategy),
      configuredProviders,
      alwaysFreeOnly: body.always_free ?? !body.include_trial_credit,
      zeroTrainingOnly: body.zero_training,
      toolsOnly: body.tools_only,
      minContext: body.min_context,
      maxCandidates: Math.min(10, Math.max(1, body.max_candidates ?? 5)),
      directApiOnly: body.direct_api ?? true,
      policyOverride,
    },
    sharedApiReliability
  );

  if (plan.candidates.length === 0) {
    return {
      router_version: 2,
      task: plan.analysis.task,
      strategy: plan.strategy,
      analysis: plan.analysis,
      recommended: null,
      fallbacks: [],
      pruned_dead_count: plan.prunedCount,
      pruned_sample: plan.prunedReasons.slice(0, 10),
      count: 0,
      generated_at: new Date().toISOString(),
    };
  }

  const [primary, ...rest] = plan.candidates;
  const recommended = buildRoutedEndpoint(
    primary!.model,
    primary!.offering,
    plan.analysis.task,
    primary
  );
  const fallbacks = rest.map((c) =>
    buildRoutedEndpoint(c.model, c.offering, plan.analysis.task, c)
  );

  return {
    router_version: 2,
    task: plan.analysis.task,
    strategy: plan.strategy,
    analysis: plan.analysis,
    recommended,
    fallbacks,
    verify_pair: plan.verifyPair
      ? {
          drafter: buildRoutedEndpoint(
            plan.verifyPair.drafter.model,
            plan.verifyPair.drafter.offering,
            plan.analysis.task,
            plan.verifyPair.drafter
          ),
          verifier: buildRoutedEndpoint(
            plan.verifyPair.verifier.model,
            plan.verifyPair.verifier.offering,
            plan.analysis.task,
            plan.verifyPair.verifier
          ),
        }
      : undefined,
    hedge_delay_ms: plan.hedgeDelayMs,
    pruned_dead_count: plan.prunedCount,
    pruned_sample: plan.prunedReasons.slice(0, 10),
    count: 1 + fallbacks.length,
    generated_at: new Date().toISOString(),
  };
}
