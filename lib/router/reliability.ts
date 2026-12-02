import type { LeaderboardModel, ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

/**
 * FreeBench Gen 2 Auto Router — Dead-Model Quarantine & Runtime Reliability Engine
 *
 * Solves Gen 1's biggest inefficiency: calling models/endpoints that succeed <1% of the time.
 * Enforces two layers of protection:
 *  1. Static/Catalog Viability Gate: Hard-prunes offerings with dead probes, <15% 7-day uptime
 *     (immediately eliminating all <1% endpoints), or extreme 24h 429 saturation.
 *  2. Live Circuit Breaker & Rolling Success-Rate Tracker: Tracks real-time outcomes per
 *     (provider_slug, provider_model_id), opens circuit with exponential backoff on chronic
 *     failures or <20% rolling success rate, and cleanly separates model-level 429s from
 *     provider/account-wide 429s and 4xx capability mismatches.
 */

export type FailureKind =
  | 'rate_limit_model'
  | 'rate_limit_account'
  | 'auth'
  | 'not_found'
  | 'timeout'
  | 'server_error'
  | 'capability_mismatch'
  | 'network_error';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface ReliabilityPolicy {
  /** Minimum 7-day canary uptime % required to be eligible. Default: 15 (eliminates <1% dead models). */
  minUptime7dPct: number;
  /** Minimum rolling runtime success rate (0..1) once `minSamplesForRateGate` calls have been observed. Default: 0.20. */
  minRuntimeSuccessRate: number;
  /** Minimum runtime observations before applying the rolling success-rate quarantine. Default: 5. */
  minSamplesForRateGate: number;
  /** Consecutive hard failures that immediately open the circuit breaker. Default: 3. */
  consecutiveFailureTrip: number;
  /** 24h crowdsourced 429 reports above which an offering is hard-pruned. Default: 15. */
  maxRateLimitReports24h: number;
  /** Rolling observation window size per endpoint. Default: 25. */
  rollingWindowSize: number;
  /** Maximum TTFT (ms) before an offering is considered severely degraded. Default: 15_000. */
  slowTtftThresholdMs: number;
}

export const DEFAULT_RELIABILITY_POLICY: ReliabilityPolicy = {
  minUptime7dPct: 15,
  minRuntimeSuccessRate: 0.2,
  minSamplesForRateGate: 5,
  consecutiveFailureTrip: 3,
  maxRateLimitReports24h: 15,
  rollingWindowSize: 25,
  slowTtftThresholdMs: 15_000,
};

export interface QuarantineReason {
  key: string;
  providerSlug: ProviderSlug;
  providerModelId: string;
  reason: string;
  source: 'catalog' | 'runtime_circuit' | 'runtime_success_rate' | 'provider_cooldown';
  remainingMs: number | null;
  uptime7d: number | null;
  runtimeSuccessRate: number | null;
  sampleCount: number;
}

export interface EndpointTelemetrySnapshot {
  key: string;
  providerSlug: ProviderSlug;
  providerModelId: string;
  state: CircuitState;
  successRate: number | null;
  sampleCount: number;
  consecutiveFailures: number;
  ewmaTtftMs: number | null;
  remainingCooldownMs: number;
  lastError: string | null;
}

interface OutcomeSample {
  ok: boolean;
  timestampMs: number;
  kind?: FailureKind;
}

interface EndpointHealthRecord {
  providerSlug: ProviderSlug;
  providerModelId: string;
  samples: OutcomeSample[];
  consecutiveFailures: number;
  circuitTrips: number;
  openUntilMs: number;
  halfOpenProbeInFlight: boolean;
  ewmaTtftMs: number | null;
  lastError: string | null;
  /** Capability flags learned from HTTP 400 mismatches (e.g. tools not supported) */
  unsupportedTools?: boolean;
  maxObservedContext?: number;
}

interface ProviderCooldownRecord {
  untilMs: number;
  reason: string;
}

/**
 * Providers where HTTP 429 on one model typically reflects a per-model or upstream-pool limit
 * rather than exhausting the entire provider account.
 */
const PER_MODEL_429_PROVIDERS = new Set<ProviderSlug>([
  'openrouter',
  'nvidia',
  'google',
  'groq',
  'kilo',
  'chutes',
  'ovhcloud',
]);

const ACCOUNT_WIDE_429_RE =
  /(account|organization|org|api key|daily quota|billing|credits? exhausted|insufficient_quota|all models)/i;

const TOOLS_UNSUPPORTED_RE =
  /(tool.?use|tools?|function.?call(ing)?).{0,40}(not supported|unsupported|invalid|does not support)/i;

const CONTEXT_OVERFLOW_RE =
  /(context.?length|maximum context|too many tokens|prompt is too long|exceeds?.{0,20}(context|token)|max_tokens)/i;

export function endpointKey(providerSlug: ProviderSlug, modelId: string): string {
  return `${providerSlug}:${modelId}`;
}

/**
 * Classifies an upstream HTTP error / network exception so the reliability engine can apply
 * the right cooldown scope and avoid falsely blacklisting healthy models on 4xx mismatches.
 */
export function classifyFailure(
  providerSlug: ProviderSlug,
  status: number,
  bodyText: string = ''
): FailureKind {
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'not_found';
  if (status === 408 || status === 504) return 'timeout';

  if (status === 400 || status === 413 || status === 422) {
    if (TOOLS_UNSUPPORTED_RE.test(bodyText) || CONTEXT_OVERFLOW_RE.test(bodyText) || status === 413) {
      return 'capability_mismatch';
    }
    return 'capability_mismatch';
  }

  if (status === 429) {
    if (!PER_MODEL_429_PROVIDERS.has(providerSlug) || ACCOUNT_WIDE_429_RE.test(bodyText)) {
      return 'rate_limit_account';
    }
    return 'rate_limit_model';
  }

  if (status >= 500) return 'server_error';
  return 'network_error';
}

/**
 * Parses Retry-After header or error body duration, with exponential backoff on repeated trips.
 */
export function computeCooldownMs(
  kind: FailureKind,
  circuitTrips: number,
  retryAfterHeader: string | null = null,
  bodyText: string = ''
): number {
  const backoffMultiplier = Math.min(16, Math.pow(2, Math.max(0, circuitTrips - 1)));

  if (retryAfterHeader) {
    const secs = Number(retryAfterHeader);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(900_000, Math.max(5_000, Math.round(secs * 1000)));
    }
  }

  const bodyMatch = bodyText.match(/try again in\s+(\d+(?:\.\d+)?)\s*(ms|s|m)\b/i);
  if (bodyMatch?.[1] && bodyMatch?.[2]) {
    const val = Number(bodyMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      const unit = bodyMatch[2].toLowerCase();
      const ms =
        unit === 'ms' ? Math.round(val) : unit === 'm' ? Math.round(val * 60_000) : Math.round(val * 1000);
      return Math.min(900_000, Math.max(5_000, ms));
    }
  }

  switch (kind) {
    case 'auth':
      return Math.min(3_600_000, 300_000 * backoffMultiplier); // 5m -> 10m -> ... -> 60m
    case 'not_found':
      return Math.min(3_600_000, 600_000 * backoffMultiplier); // 10m -> 20m -> ... -> 60m (dead model ID)
    case 'rate_limit_account':
      return Math.min(600_000, 60_000 * backoffMultiplier);
    case 'rate_limit_model':
      return Math.min(600_000, 45_000 * backoffMultiplier);
    case 'timeout':
      return Math.min(600_000, 30_000 * backoffMultiplier);
    case 'server_error':
    case 'network_error':
      return Math.min(900_000, 25_000 * backoffMultiplier);
    case 'capability_mismatch':
      return 0; // Do not globally cool down for request-specific 4xx
  }
}

/**
 * Evaluates catalog-level viability of a `(model, offering)` pair.
 * Returns `null` if viable, or a human-readable quarantine reason if the offering should
 * be hard-pruned (e.g., <1% or <15% uptime, dead probe, chronic 429 storm).
 */
export function evaluateCatalogViability(
  model: LeaderboardModel,
  offering: ProviderOffering,
  policy: ReliabilityPolicy = DEFAULT_RELIABILITY_POLICY
): string | null {
  // 1. Hard uptime floor — eliminates all <1% working models immediately
  if (offering.uptime_7d != null && offering.uptime_7d < policy.minUptime7dPct) {
    return `catalog_low_uptime:${offering.uptime_7d.toFixed(1)}%<${policy.minUptime7dPct}%`;
  }

  // 2. Last canary probe failed AND historical uptime is poor or zero
  if (offering.last_probe_ok === false) {
    if (offering.uptime_7d == null || offering.uptime_7d < 50) {
      return `catalog_probe_failed:uptime=${offering.uptime_7d ?? 'unknown'}`;
    }
  }

  // 3. Chronic 24h crowdsourced 429 saturation
  const reports24h = offering.rate_limit_reports_24h ?? 0;
  if (reports24h >= policy.maxRateLimitReports24h) {
    return `catalog_429_saturated:${reports24h}_reports_24h`;
  }

  // 4. Aborted eval on this exact provider with no healthy probe
  if (
    model.latest_eval_status === 'aborted' &&
    model.latest_eval_provider === offering.provider_slug &&
    offering.last_probe_ok !== true &&
    (offering.uptime_7d == null || offering.uptime_7d < 60)
  ) {
    return `catalog_eval_aborted:${model.latest_eval_abort_reason ?? 'unknown'}`;
  }

  return null;
}

/**
 * Real-time reliability & circuit-breaker engine for the Gen 2 Auto Router.
 */
export class ReliabilityEngine {
  private readonly records = new Map<string, EndpointHealthRecord>();
  private readonly providerCooldowns = new Map<ProviderSlug, ProviderCooldownRecord>();
  private readonly policy: ReliabilityPolicy;
  private readonly now: () => number;

  constructor(
    policy: Partial<ReliabilityPolicy> = {},
    now: () => number = Date.now
  ) {
    this.policy = { ...DEFAULT_RELIABILITY_POLICY, ...policy };
    this.now = now;
  }

  getPolicy(): ReliabilityPolicy {
    return this.policy;
  }

  private getOrCreate(providerSlug: ProviderSlug, modelId: string): EndpointHealthRecord {
    const key = endpointKey(providerSlug, modelId);
    let rec = this.records.get(key);
    if (!rec) {
      rec = {
        providerSlug,
        providerModelId: modelId,
        samples: [],
        consecutiveFailures: 0,
        circuitTrips: 0,
        openUntilMs: 0,
        halfOpenProbeInFlight: false,
        ewmaTtftMs: null,
        lastError: null,
      };
      this.records.set(key, rec);
    }
    return rec;
  }

  private pushSample(rec: EndpointHealthRecord, sample: OutcomeSample): void {
    rec.samples.push(sample);
    if (rec.samples.length > this.policy.rollingWindowSize) {
      rec.samples.splice(0, rec.samples.length - this.policy.rollingWindowSize);
    }
  }

  /**
   * Records a successful upstream response (200 OK) with observed TTFT/latency.
   */
  recordSuccess(providerSlug: ProviderSlug, modelId: string, ttftMs: number): void {
    const currentMs = this.now();
    const rec = this.getOrCreate(providerSlug, modelId);
    this.pushSample(rec, { ok: true, timestampMs: currentMs });

    rec.consecutiveFailures = 0;
    rec.circuitTrips = Math.max(0, rec.circuitTrips - 1);
    rec.openUntilMs = 0;
    rec.halfOpenProbeInFlight = false;
    rec.lastError = null;

    if (Number.isFinite(ttftMs) && ttftMs > 0) {
      // EWMA with alpha = 0.3 for responsive latency tracking
      rec.ewmaTtftMs = rec.ewmaTtftMs == null ? ttftMs : rec.ewmaTtftMs * 0.7 + ttftMs * 0.3;
    }
  }

  /**
   * Records an upstream failure, updating rolling success rate, circuit breaker, and
   * scoped cooldown windows. Returns the applied cooldown duration in ms.
   */
  recordFailure(
    providerSlug: ProviderSlug,
    modelId: string,
    status: number,
    retryAfterHeader: string | null = null,
    bodyText: string = '',
    reason?: string
  ): { cooldownMs: number; kind: FailureKind; circuitOpened: boolean } {
    const currentMs = this.now();
    const rec = this.getOrCreate(providerSlug, modelId);
    const kind = classifyFailure(providerSlug, status, bodyText);
    const label = reason ?? `HTTP ${status} (${kind})`;

    rec.halfOpenProbeInFlight = false;
    rec.lastError = label;

    // 4xx capability mismatch: learn constraint, don't penalize global health
    if (kind === 'capability_mismatch') {
      if (TOOLS_UNSUPPORTED_RE.test(bodyText)) {
        rec.unsupportedTools = true;
      }
      return { cooldownMs: 0, kind, circuitOpened: false };
    }

    this.pushSample(rec, { ok: false, timestampMs: currentMs, kind });
    rec.consecutiveFailures += 1;

    const successRate = this.computeSuccessRate(rec);
    const rateTripped =
      rec.samples.length >= this.policy.minSamplesForRateGate &&
      successRate !== null &&
      successRate < this.policy.minRuntimeSuccessRate;

    const shouldTripCircuit =
      kind === 'auth' ||
      kind === 'not_found' ||
      rec.consecutiveFailures >= this.policy.consecutiveFailureTrip ||
      rateTripped;

    if (shouldTripCircuit) {
      rec.circuitTrips += 1;
    }

    let cooldownMs = computeCooldownMs(
      kind,
      Math.max(1, rec.circuitTrips),
      retryAfterHeader,
      bodyText
    );

    // Severe quarantine for chronic <20% runtime success rate (e.g., <1% models)
    if (rateTripped) {
      cooldownMs = Math.max(cooldownMs, Math.min(3_600_000, 300_000 * Math.max(1, rec.circuitTrips)));
    }

    rec.openUntilMs = Math.max(rec.openUntilMs, currentMs + cooldownMs);

    if (kind === 'auth' || kind === 'rate_limit_account') {
      const existing = this.providerCooldowns.get(providerSlug);
      const untilMs = Math.max(existing?.untilMs ?? 0, currentMs + cooldownMs);
      this.providerCooldowns.set(providerSlug, { untilMs, reason: label });
    }

    return { cooldownMs, kind, circuitOpened: shouldTripCircuit };
  }

  private computeSuccessRate(rec: EndpointHealthRecord): number | null {
    if (rec.samples.length === 0) return null;
    let okCount = 0;
    for (const s of rec.samples) {
      if (s.ok) okCount += 1;
    }
    return okCount / rec.samples.length;
  }

  /**
   * Returns current circuit state (`CLOSED`, `OPEN`, `HALF_OPEN`) and remaining cooldown ms.
   */
  getEndpointStatus(
    providerSlug: ProviderSlug,
    modelId: string
  ): {
    state: CircuitState;
    remainingCooldownMs: number;
    successRate: number | null;
    sampleCount: number;
    ewmaTtftMs: number | null;
    unsupportedTools: boolean;
  } {
    const currentMs = this.now();
    const rec = this.records.get(endpointKey(providerSlug, modelId));
    const provCd = this.providerCooldowns.get(providerSlug);
    const provRemaining = provCd && provCd.untilMs > currentMs ? provCd.untilMs - currentMs : 0;

    if (provCd && provCd.untilMs <= currentMs) {
      this.providerCooldowns.delete(providerSlug);
    }

    if (!rec) {
      return {
        state: provRemaining > 0 ? 'OPEN' : 'CLOSED',
        remainingCooldownMs: provRemaining,
        successRate: null,
        sampleCount: 0,
        ewmaTtftMs: null,
        unsupportedTools: false,
      };
    }

    const endpointRemaining = rec.openUntilMs > currentMs ? rec.openUntilMs - currentMs : 0;
    const remainingCooldownMs = Math.max(endpointRemaining, provRemaining);
    const successRate = this.computeSuccessRate(rec);

    let state: CircuitState = 'CLOSED';
    if (remainingCooldownMs > 0) {
      state = 'OPEN';
    } else if (rec.circuitTrips > 0) {
      state = 'HALF_OPEN';
    }

    return {
      state,
      remainingCooldownMs,
      successRate,
      sampleCount: rec.samples.length,
      ewmaTtftMs: rec.ewmaTtftMs,
      unsupportedTools: Boolean(rec.unsupportedTools),
    };
  }

  /**
   * Returns a QuarantineReason if the offering should NOT be called right now,
   * or `null` if it is eligible for routing.
   */
  checkEligibility(
    model: LeaderboardModel,
    offering: ProviderOffering,
    requiresTools: boolean = false
  ): QuarantineReason | null {
    const key = endpointKey(offering.provider_slug, offering.provider_model_id);
    const status = this.getEndpointStatus(offering.provider_slug, offering.provider_model_id);

    // 1. Learned capability incompatibility
    if (requiresTools && status.unsupportedTools) {
      return {
        key,
        providerSlug: offering.provider_slug,
        providerModelId: offering.provider_model_id,
        reason: 'runtime_tools_unsupported',
        source: 'runtime_circuit',
        remainingMs: null,
        uptime7d: offering.uptime_7d ?? null,
        runtimeSuccessRate: status.successRate,
        sampleCount: status.sampleCount,
      };
    }

    // 2. Hard catalog viability gate (prunes <1% / dead models before ever calling them)
    const catalogReason = evaluateCatalogViability(model, offering, this.policy);
    if (catalogReason) {
      return {
        key,
        providerSlug: offering.provider_slug,
        providerModelId: offering.provider_model_id,
        reason: catalogReason,
        source: 'catalog',
        remainingMs: null,
        uptime7d: offering.uptime_7d ?? null,
        runtimeSuccessRate: status.successRate,
        sampleCount: status.sampleCount,
      };
    }

    // 3. Active circuit breaker / provider cooldown
    if (status.state === 'OPEN') {
      const provCd = this.providerCooldowns.get(offering.provider_slug);
      const isProv = Boolean(provCd && provCd.untilMs > this.now());
      return {
        key,
        providerSlug: offering.provider_slug,
        providerModelId: offering.provider_model_id,
        reason: isProv ? `provider_cooldown:${provCd!.reason}` : `circuit_open`,
        source: isProv ? 'provider_cooldown' : 'runtime_circuit',
        remainingMs: status.remainingCooldownMs,
        uptime7d: offering.uptime_7d ?? null,
        runtimeSuccessRate: status.successRate,
        sampleCount: status.sampleCount,
      };
    }

    return null;
  }

  /**
   * Computes a normalized reliability score in [0, 100] blending catalog canary health
   * and live runtime success rate.
   */
  computeReliabilityScore(offering: ProviderOffering): number {
    const status = this.getEndpointStatus(offering.provider_slug, offering.provider_model_id);

    // Catalog component (0..100)
    let catalogScore = offering.uptime_7d != null ? Math.max(0, Math.min(100, offering.uptime_7d)) : 78;
    if (offering.last_probe_ok === true) {
      catalogScore = Math.min(100, catalogScore + 5);
    } else if (offering.last_probe_ok === false) {
      catalogScore = Math.max(0, catalogScore - 30);
    }

    const reports24h = offering.rate_limit_reports_24h ?? 0;
    if (reports24h > 0) {
      catalogScore = Math.max(0, catalogScore - Math.min(40, reports24h * 4));
    }

    // Runtime component (0..100) — gradually outweighs catalog as samples accumulate
    if (status.successRate !== null && status.sampleCount > 0) {
      const runtimeScore = status.successRate * 100;
      const runtimeWeight = Math.min(0.75, status.sampleCount / 10);
      let blended = catalogScore * (1 - runtimeWeight) + runtimeScore * runtimeWeight;
      if (status.state === 'HALF_OPEN') {
        blended *= 0.65; // Deprioritize recovering endpoints behind known-healthy ones
      }
      return Math.max(0, Math.min(100, blended));
    }

    return Math.max(0, Math.min(100, catalogScore));
  }

  /**
   * Lists all endpoints currently tracked with live telemetry (for `/health` & `/ui`).
   */
  getTelemetrySnapshots(): EndpointTelemetrySnapshot[] {
    const snapshots: EndpointTelemetrySnapshot[] = [];
    for (const rec of this.records.values()) {
      const st = this.getEndpointStatus(rec.providerSlug, rec.providerModelId);
      snapshots.push({
        key: endpointKey(rec.providerSlug, rec.providerModelId),
        providerSlug: rec.providerSlug,
        providerModelId: rec.providerModelId,
        state: st.state,
        successRate: st.successRate !== null ? Number(st.successRate.toFixed(3)) : null,
        sampleCount: st.sampleCount,
        consecutiveFailures: rec.consecutiveFailures,
        ewmaTtftMs: st.ewmaTtftMs !== null ? Math.round(st.ewmaTtftMs) : null,
        remainingCooldownMs: st.remainingCooldownMs,
        lastError: rec.lastError,
      });
    }
    return snapshots.sort((a, b) => b.sampleCount - a.sampleCount);
  }

  /**
   * Lists active cooldown windows in the legacy format expected by `/health`.
   */
  getActiveCooldowns(): Array<{ key: string; remainingMs: number; reason: string }> {
    const currentMs = this.now();
    const active: Array<{ key: string; remainingMs: number; reason: string }> = [];

    for (const [slug, cd] of this.providerCooldowns.entries()) {
      if (cd.untilMs > currentMs) {
        active.push({
          key: `provider:${slug}`,
          remainingMs: cd.untilMs - currentMs,
          reason: cd.reason,
        });
      }
    }

    for (const rec of this.records.values()) {
      if (rec.openUntilMs > currentMs) {
        active.push({
          key: endpointKey(rec.providerSlug, rec.providerModelId),
          remainingMs: rec.openUntilMs - currentMs,
          reason: rec.lastError ?? 'circuit_open',
        });
      }
    }

    return active.sort((a, b) => b.remainingMs - a.remainingMs);
  }
}
