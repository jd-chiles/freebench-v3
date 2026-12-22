import { appendFileSync } from 'node:fs';
import {
  pollAiderPolyglot,
  pollBfcl,
  pollEpochBenchmarks,
  pollLiveBench,
  pollSweBenchVerified,
} from '@/lib/benchmarks';
import {
  indexBenchmarkScores,
  readAllBenchmarkRows,
} from '@/lib/benchmarks/rollup';
import type {
  BenchmarkMetricKey,
  BenchmarkPollResult,
  BenchmarkSource,
} from '@/lib/benchmarks/types';
import { normalizeModelId } from '@/lib/normalization/normalize';
import {
  hasProbeCredentials,
  isProbeAccountError,
  runRotatingCanaryProbes,
  selectStalestProbeTargets,
} from '@/lib/probes/canary';
import { pollAllProviders } from '@/lib/providers';
import {
  formatErrorMessage,
  isAuthExpiredError,
  shouldApplyDeactivation,
  tagProviderError,
} from '@/lib/providers/http';
import {
  dedupeDiscoveredModelsByCanonicalId,
  resolveEffectiveLimits,
} from '@/lib/providers/limits';
import { getProvidersConfig, type ProviderPollResult, type ProviderSlug } from '@/lib/providers/types';
import { getSiteUrl } from '@/lib/site';
import {
  dispatchAvailabilityEvents,
  dispatchKeyExpiredAlerts,
  dispatchProviderDegradationAlerts,
  type KeyExpiredAlert,
  type PendingAvailabilityEvent,
  type ProviderDegradationAlert,
} from '@/lib/publishing/dispatch';
import { dedupePulseItemsByUrl, pollAllPulseSources } from '@/lib/pulse';
import { computeCohortCompositeScores } from '@/lib/scoring/composite';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import type { SyncErrorLogEntry } from '@/lib/supabase/types';
import { APP_VERSION_TAG } from '@/lib/version';
import { formatSyncStepSummary, shouldFailSyncProcess } from '@/lib/sync/result';

interface CliFlags {
  dryRun: boolean;
  providersOnly: boolean;
  benchmarksOnly: boolean;
  pulseOnly: boolean;
  probesOnly: boolean;
  withProbes: boolean;
  benchmarksIfStale: boolean;
  forceBenchmarks: boolean;
  failOnPartial: boolean;
}

interface ModelBatchRow {
  canonical_id: string;
  display_name: string;
  family: string | null;
  parameter_count: string | null;
  context_window: number | null;
  supports_tools: boolean | null;
  supports_vision: boolean | null;
  is_open_weights: boolean | null;
}

interface ScoreUpsertRow {
  canonical_id: string;
  source: BenchmarkSource;
  metric_key: BenchmarkMetricKey;
  score: number;
  release_tag: string;
  raw_model_name: string;
  measured_at: string;
}

function logLine(message: string): void {
  process.stdout.write(`${message}\n`);
}

function assertNoError(
  error: { message: string; code?: string } | null | undefined,
  context: string
): void {
  if (error) {
    throw new Error(`${context}: ${error.message}${error.code ? ` (${error.code})` : ''}`);
  }
}

function parseFlags(argv: string[]): CliFlags {
  const args = new Set(argv.slice(2));
  return {
    dryRun: args.has('--dry-run'),
    providersOnly: args.has('--providers-only'),
    benchmarksOnly: args.has('--benchmarks-only'),
    pulseOnly: args.has('--pulse-only'),
    probesOnly: args.has('--probes-only'),
    withProbes: args.has('--with-probes'),
    benchmarksIfStale: args.has('--benchmarks-if-stale'),
    forceBenchmarks: args.has('--force-benchmarks'),
    failOnPartial: args.has('--fail-on-partial'),
  };
}

function printDryRunSummary(
  providerResults: ProviderPollResult[],
  benchmarkResults: BenchmarkPollResult[],
  pulseCount: number
): void {
  logLine(`\n=== FreeBench ${APP_VERSION_TAG} Dry-Run Summary ===`);

  if (providerResults.length > 0) {
    logLine('\n[Providers]');
    for (const res of providerResults) {
      if (res.ok) {
        const tag = shouldApplyDeactivation(res) ? 'OK  ' : 'PART';
        logLine(
          `  ${tag} ${res.provider_slug.padEnd(13)} | ${String(res.models.length).padStart(3)} free models | ${res.duration_ms}ms`
        );
        const sample = res.models
          .slice(0, 3)
          .map((m) => `${m.provider_model_id} (trains=${m.trains_on_data})`)
          .join(', ');
        if (sample) {
          logLine(`       sample: ${sample}`);
        }
      } else {
        const tag = res.skipped ? 'SKIP' : 'ERR ';
        logLine(
          `  ${tag} ${res.provider_slug.padEnd(13)} | ${res.error ?? 'Unknown error'} | ${res.duration_ms}ms`
        );
      }
    }
  }

  if (benchmarkResults.length > 0) {
    logLine('\n[Benchmarks]');
    for (const res of benchmarkResults) {
      if (res.ok) {
        logLine(
          `  OK   ${res.source.padEnd(13)} | ${String(res.observations.length).padStart(4)} observations (${res.release_tag ?? 'latest'}) | ${res.duration_ms}ms`
        );
      } else {
        logLine(
          `  ERR  ${res.source.padEnd(13)} | ${res.error ?? 'Unknown error'} | ${res.duration_ms}ms`
        );
      }
    }
  }

  if (pulseCount > 0) {
    logLine(`\n[Pulse] Collected ${pulseCount} deduplicated feed items`);
  }
  logLine('');
}

async function getStaleBenchmarkSources(): Promise<BenchmarkSource[]> {
  const supabase = getSupabaseAdminClient();
  const sources: BenchmarkSource[] = ['epoch', 'livebench', 'bfcl', 'aider', 'swebench'];
  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;

  const checks = await Promise.all(
    sources.map(async (source) => {
      const { data, error } = await supabase
        .from('benchmark_scores')
        .select('measured_at')
        .eq('source', source)
        .order('measured_at', { ascending: false })
        .limit(1);

      if (error || !data || data.length === 0) return source;
      const latest = data[0]?.measured_at as string | undefined;
      if (!latest || Date.parse(latest) < cutoffMs) return source;
      return null;
    })
  );

  return checks.filter((s): s is BenchmarkSource => s !== null);
}

async function pollSelectedBenchmarks(sources: BenchmarkSource[]): Promise<BenchmarkPollResult[]> {
  if (sources.length === 0) return [];

  const runners: Partial<Record<BenchmarkSource, () => Promise<BenchmarkPollResult>>> = {
    epoch: pollEpochBenchmarks,
    livebench: pollLiveBench,
    bfcl: pollBfcl,
    aider: pollAiderPolyglot,
    swebench: pollSweBenchVerified,
  };

  const settled = await Promise.allSettled(
    sources.map((source) => {
      const runner = runners[source];
      return runner
        ? runner()
        : Promise.resolve<BenchmarkPollResult>({
            source,
            ok: true,
            observations: [],
            duration_ms: 0,
          });
    })
  );
  return settled.map((outcome, idx) => {
    const source = sources[idx] ?? 'epoch';
    if (outcome.status === 'fulfilled') return outcome.value;
    return {
      source,
      ok: false,
      observations: [],
      error: formatErrorMessage(outcome.reason),
      duration_ms: 0,
    };
  });
}

async function triggerIsrRevalidation(canonicalIds: string[]): Promise<void> {
  const hasSiteConfig = Boolean(
    process.env.SITE_URL?.trim() ||
      process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  );
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!hasSiteConfig || !secret) {
    if (process.env.GITHUB_ACTIONS === 'true') throw new Error('Missing sync revalidation configuration');
    return;
  }

  const response = await fetch(`${getSiteUrl()}/api/revalidate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({ canonicalIds }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Revalidation returned HTTP ${response.status}`);
  logLine(`[ISR] Revalidation HTTP ${response.status}`);
}

function mergeModelBatchEntry(
  map: Map<string, ModelBatchRow>,
  incoming: ModelBatchRow
): void {
  const existing = map.get(incoming.canonical_id);
  if (!existing) {
    map.set(incoming.canonical_id, incoming);
    return;
  }

  existing.display_name = existing.display_name || incoming.display_name;
  existing.family = existing.family ?? incoming.family;
  existing.parameter_count = existing.parameter_count ?? incoming.parameter_count;
  existing.is_open_weights = existing.is_open_weights ?? incoming.is_open_weights;

  if (incoming.context_window !== null) {
    existing.context_window = Math.max(existing.context_window ?? 0, incoming.context_window);
  }
  if (incoming.supports_tools === true || existing.supports_tools === true) {
    existing.supports_tools = true;
  } else {
    existing.supports_tools = existing.supports_tools ?? incoming.supports_tools;
  }
  if (incoming.supports_vision === true || existing.supports_vision === true) {
    existing.supports_vision = true;
  } else {
    existing.supports_vision = existing.supports_vision ?? incoming.supports_vision;
  }
}

function shouldReplaceScoreRow(existing: ScoreUpsertRow, candidate: ScoreUpsertRow): boolean {
  if (candidate.source === 'livebench' && candidate.release_tag !== existing.release_tag) {
    return candidate.release_tag.localeCompare(existing.release_tag) > 0;
  }
  if (candidate.source === 'bfcl') {
    const existingFc = /\(FC\)/i.test(existing.raw_model_name);
    const candidateFc = /\(FC\)/i.test(candidate.raw_model_name);
    if (candidateFc && !existingFc) return true;
    if (existingFc && !candidateFc) return false;
  }
  return candidate.score > existing.score;
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv);
  const runProviders = !flags.benchmarksOnly && !flags.pulseOnly && !flags.probesOnly;
  let benchmarkSources: BenchmarkSource[] =
    !flags.providersOnly && !flags.pulseOnly && !flags.probesOnly
      ? ['epoch', 'livebench', 'bfcl', 'aider', 'swebench']
      : [];
  const runPulse = !flags.providersOnly && !flags.benchmarksOnly && !flags.probesOnly;
  const runProbes =
    flags.probesOnly ||
    flags.withProbes ||
    (!flags.benchmarksOnly && !flags.pulseOnly && !flags.providersOnly);

  if (!flags.dryRun && benchmarkSources.length > 0 && flags.benchmarksIfStale && !flags.forceBenchmarks) {
    benchmarkSources = await getStaleBenchmarkSources();
    if (benchmarkSources.length === 0) {
      logLine('[Benchmarks] All 5 benchmark sources < 24h old; skipping download');
    } else {
      logLine(`[Benchmarks] Refreshing stale sources: ${benchmarkSources.join(', ')}`);
    }
  }

  const catalogStartedAt = new Date().toISOString();
  const [providerResults, benchmarkResults, pulseAggregate] = await Promise.all([
    runProviders ? pollAllProviders() : Promise.resolve<ProviderPollResult[]>([]),
    pollSelectedBenchmarks(benchmarkSources),
    runPulse ? pollAllPulseSources() : Promise.resolve({ items: [], results: [] }),
  ]);

  if (flags.dryRun) {
    printDryRunSummary(providerResults, benchmarkResults, pulseAggregate.items.length);
    return;
  }

  const supabase = getSupabaseAdminClient();
  const errorLog: SyncErrorLogEntry[] = [];

  const { data: runInsert, error: runInsertError } = await supabase
    .from('sync_runs')
    .insert({ status: 'running' })
    .select('id')
    .single();

  if (runInsertError || !runInsert) {
    throw new Error(`Failed to initialize sync_runs row: ${runInsertError?.message ?? 'unknown'}`);
  }
  const syncRunId = runInsert.id as string;

  const pendingEvents: PendingAvailabilityEvent[] = [];
  const keyExpiredAlerts: KeyExpiredAlert[] = [];
  let providersSucceeded = 0;
  let providersFailed = 0;
  let benchmarksUpdated = 0;
  let pulseItemsAdded = 0;
  const touchedCanonicalIds = new Set<string>();

  try {
    const { data: previousSuccessfulRun, error: previousSuccessfulRunError } = await supabase
      .from('sync_runs')
      .select('completed_at')
      .eq('status', 'success')
      .neq('id', syncRunId)
      .not('completed_at', 'is', null)
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    assertNoError(previousSuccessfulRunError, 'Failed reading last successful sync');
    const previousSuccessfulAt =
      typeof previousSuccessfulRun?.completed_at === 'string' ? previousSuccessfulRun.completed_at : null;

    const { count: existingAvailCount, error: availCountError } = await supabase
      .from('provider_availability')
      .select('id', { count: 'exact', head: true });
    assertNoError(availCountError, 'Failed counting provider_availability');
    const isInitialSeed = (existingAvailCount ?? 0) === 0;

    // 1. Process provider poll results in batch
    const modelBatchMap = new Map<string, ModelBatchRow>();
    const unmappedBatchMap = new Map<string, Record<string, unknown>>();
    const resolvedProviderIdsBySlug = new Map<string, string[]>();

    for (const result of providerResults) {
      if (result.skipped) {
        continue;
      }

      if (!result.ok || result.models.length === 0) {
        providersFailed += 1;
        const taggedError = tagProviderError(
          result.error ?? 'Zero models returned; existing rows preserved'
        );
        errorLog.push({
          provider: result.provider_slug,
          error: taggedError,
        });
        if (isAuthExpiredError(taggedError)) {
          keyExpiredAlerts.push({
            provider: result.provider_slug,
            envVar: getProvidersConfig()[result.provider_slug].env_var,
            error: taggedError,
          });
        }
        continue;
      }

      providersSucceeded += 1;
      const canRetire = shouldApplyDeactivation(result);
      const observedAt = new Date().toISOString();
      if (!canRetire) {
        errorLog.push({
          provider: result.provider_slug,
          error: 'Partial catalog observed; missing offers preserved',
        });
      }

      const { data: previousRows, error: prevErr } = await supabase
        .from('provider_availability')
        .select('id, canonical_id, provider_model_id, rpm_limit, rpd_limit')
        .eq('provider_slug', result.provider_slug)
        .eq('is_available', true);
      assertNoError(prevErr, `Failed reading previous rows for ${result.provider_slug}`);

      const previousActiveMap = new Map((previousRows ?? []).map((row) => [row.provider_model_id, row]));
      const previousCanonicals = new Set((previousRows ?? []).map((row) => row.canonical_id));

      const activeIds = new Set<string>();
      const availabilityUpserts: Array<Record<string, unknown>> = [];
      const matchedRawIds: string[] = [];

      const dedupedModels = dedupeDiscoveredModelsByCanonicalId(result.models);

      for (const { model, norm } of dedupedModels) {
        activeIds.add(model.provider_model_id);
        touchedCanonicalIds.add(norm.canonicalId);

        if (!norm.matched) {
          unmappedBatchMap.set(`provider:${model.provider_slug}:${model.provider_model_id}`, {
            origin_type: 'provider',
            source_slug: model.provider_slug,
            raw_id: model.provider_model_id,
            suggested_canonical_id: norm.canonicalId,
            sample_metadata: {
              raw_display_name: model.raw_display_name ?? null,
              context_window: model.context_window,
            },
            last_seen_at: new Date().toISOString(),
          });
        } else {
          matchedRawIds.push(model.provider_model_id);
        }

        const effectiveContext = model.context_window ?? norm.fallbackContextWindow;

        mergeModelBatchEntry(modelBatchMap, {
          canonical_id: norm.canonicalId,
          display_name: norm.displayName,
          family: norm.family,
          parameter_count: norm.parameterCount,
          context_window: effectiveContext,
          supports_tools: model.supports_tools,
          supports_vision: model.supports_vision,
          is_open_weights: norm.isOpenWeights,
        });

        const resolvedLimits = resolveEffectiveLimits({
          provider_slug: model.provider_slug,
          provider_model_id: model.provider_model_id,
          rpm_limit: model.rpm_limit,
          rpd_limit: model.rpd_limit,
        });

        availabilityUpserts.push({
          canonical_id: norm.canonicalId,
          provider_slug: model.provider_slug,
          provider_model_id: model.provider_model_id,
          raw_display_name: model.raw_display_name ?? null,
          context_window: effectiveContext,
          supports_tools: model.supports_tools,
          supports_vision: model.supports_vision,
          rpm_limit: resolvedLimits.rpmLabel,
          rpd_limit: resolvedLimits.rpdLabel,
          rpm_int: resolvedLimits.rpmInt,
          rpd_int: resolvedLimits.rpdInt,
          tpm_int: resolvedLimits.tpmInt,
          tpd_int: resolvedLimits.tpdInt,
          quota_reset_tz: resolvedLimits.quotaResetTz,
          tier_type: model.tier_type,
          trains_on_data: model.trains_on_data,
          requires_credit_card: model.requires_credit_card,
          signup_url: model.signup_url,
          zdr_available: model.zdr_available ?? false,
          is_available: true,
          last_checked_at: observedAt,
        });

        const prevOffering = previousActiveMap.get(model.provider_model_id);
        if (!isInitialSeed && !prevOffering && !previousCanonicals.has(norm.canonicalId)) {
          pendingEvents.push({
            event_type: 'model_added',
            canonical_id: norm.canonicalId,
            provider_slug: model.provider_slug,
            provider_model_id: model.provider_model_id,
            freebench_score: null,
            headline: `${norm.displayName} is now free on ${model.provider_slug}`,
            summary_md: `Discovered \`${model.provider_model_id}\` on **${model.provider_slug}** (${resolvedLimits.rpmLabel}, ${resolvedLimits.rpdLabel}).`,
            published_channels: [],
          });
        } else if (
          !isInitialSeed &&
          prevOffering &&
          (prevOffering.rpm_limit !== resolvedLimits.rpmLabel ||
            prevOffering.rpd_limit !== resolvedLimits.rpdLabel)
        ) {
          pendingEvents.push({
            event_type: 'quota_changed',
            canonical_id: norm.canonicalId,
            provider_slug: model.provider_slug,
            provider_model_id: model.provider_model_id,
            freebench_score: null,
            headline: `${norm.displayName} quota updated on ${model.provider_slug}`,
            summary_md: `Free limits on **${model.provider_slug}** changed from ${prevOffering.rpm_limit} / ${prevOffering.rpd_limit} to ${resolvedLimits.rpmLabel} / ${resolvedLimits.rpdLabel}.`,
            published_channels: [],
          });
        }
      }

      if (matchedRawIds.length > 0) {
        resolvedProviderIdsBySlug.set(result.provider_slug, matchedRawIds);
      }

      // Flush canonical models for this batch before provider_availability FK upsert
      if (modelBatchMap.size > 0) {
        const { error: modelBatchErr } = await supabase.rpc('upsert_models_batch', {
          p_models: [...modelBatchMap.values()],
        });
        assertNoError(modelBatchErr, 'upsert_models_batch failed (providers)');
        modelBatchMap.clear();
      }

      if (availabilityUpserts.length > 0) {
        const { error: availErr } = await supabase
          .from('provider_availability')
          .upsert(availabilityUpserts, {
            onConflict: 'provider_slug,provider_model_id',
          });
        assertNoError(availErr, `provider_availability upsert failed for ${result.provider_slug}`);
      }

      if (!canRetire) continue;

      const missingRows = (previousRows ?? []).filter((row) => !activeIds.has(row.provider_model_id));
      const listedCanonicals = new Set(dedupedModels.map(({ norm }) => norm.canonicalId));
      for (let offset = 0; offset < missingRows.length; offset += 100) {
        const { data: deactivatedRows, error: deactErr } = await supabase
          .from('provider_availability')
          .update({ is_available: false })
          .eq('provider_slug', result.provider_slug)
          .eq('is_available', true)
          // A different sync may have observed the offer while this catalog was in flight.
          .lt('last_checked_at', catalogStartedAt)
          .in('id', missingRows.slice(offset, offset + 100).map((row) => row.id))
          .select('canonical_id, provider_model_id');
        assertNoError(deactErr, `Failed to deactivate missing offers for ${result.provider_slug}`);

        for (const dropped of deactivatedRows ?? []) {
          const canonicalId = dropped.canonical_id as string;
          touchedCanonicalIds.add(canonicalId);
          // When a different API alias wins deduplication, the canonical model is still listed.
          if (isInitialSeed || listedCanonicals.has(canonicalId)) continue;

          const providerModelId = dropped.provider_model_id as string;
          pendingEvents.push({
            event_type: 'model_dropped',
            canonical_id: canonicalId,
            provider_slug: result.provider_slug,
            provider_model_id: providerModelId,
            freebench_score: null,
            headline: `${canonicalId} dropped from ${result.provider_slug} free tier`,
            summary_md: `\`${providerModelId}\` no longer appeared in the complete **${result.provider_slug}** catalog snapshot.`,
            published_channels: [],
          });
        }
      }
    }

    for (const [slug, matchedRawIds] of resolvedProviderIdsBySlug.entries()) {
      const { error: markMappedErr } = await supabase
        .from('unmapped_entities')
        .update({ status: 'mapped', last_seen_at: new Date().toISOString() })
        .eq('origin_type', 'provider')
        .eq('source_slug', slug)
        .eq('status', 'pending')
        .in('raw_id', matchedRawIds);
      assertNoError(markMappedErr, `Failed marking mapped unmapped_entities for ${slug}`);
    }

    // 2. Process benchmark observations (including alias-matched canonical models not yet active)
    const { data: leaderBeforeRows, error: leaderBeforeErr } = await supabase
      .from('v_leaderboard_models')
      .select('canonical_id')
      .gte('benchmark_coverage', 2)
      .not('freebench_score', 'is', null)
      .order('freebench_score', { ascending: false, nullsFirst: false })
      .order('canonical_id')
      .limit(1);
    assertNoError(leaderBeforeErr, 'Failed reading current #1 leader');
    const previousLeaderId = (leaderBeforeRows?.[0]?.canonical_id as string | undefined) ?? null;

    const existingModelsRows = benchmarkResults.some((result) => result.observations.length > 0)
      ? await readAllBenchmarkRows('Failed reading existing model IDs', (from, to) =>
          supabase.from('models').select('canonical_id').order('canonical_id').range(from, to)
        )
      : [];
    const existingModelIds = new Set(existingModelsRows.map((m) => m.canonical_id));

    const benchmarkModelBatch = new Map<string, ModelBatchRow>();
    const dedupScoreMap = new Map<string, ScoreUpsertRow>();

    for (const bResult of benchmarkResults) {
      if (!bResult.ok) {
        errorLog.push({
          source: bResult.source,
          error: bResult.error ?? 'Benchmark fetch failed',
        });
        continue;
      }

      const nowIso = new Date().toISOString();
      const matchedBenchmarkRawIds: string[] = [];

      for (const obs of bResult.observations) {
        const norm = normalizeModelId(obs.raw_model_name);
        if (!norm.matched && !existingModelIds.has(norm.canonicalId)) {
          unmappedBatchMap.set(`benchmark:${obs.source}:${obs.raw_model_name}`, {
            origin_type: 'benchmark',
            source_slug: obs.source,
            raw_id: obs.raw_model_name,
            suggested_canonical_id: norm.canonicalId,
            sample_metadata: { metric_key: obs.metric_key, score: obs.score },
            last_seen_at: nowIso,
          });
          continue;
        }

        if (norm.matched) {
          matchedBenchmarkRawIds.push(obs.raw_model_name);
        }

        if (!existingModelIds.has(norm.canonicalId)) {
          mergeModelBatchEntry(benchmarkModelBatch, {
            canonical_id: norm.canonicalId,
            display_name: norm.displayName,
            family: norm.family,
            parameter_count: norm.parameterCount,
            context_window: norm.fallbackContextWindow,
            supports_tools: null,
            supports_vision: null,
            is_open_weights: norm.isOpenWeights,
          });
          existingModelIds.add(norm.canonicalId);
        }

        const dedupKey = `${norm.canonicalId}:${obs.source}:${obs.metric_key}`;
        const candidate: ScoreUpsertRow = {
          canonical_id: norm.canonicalId,
          source: obs.source,
          metric_key: obs.metric_key,
          score: obs.score,
          release_tag: obs.release_tag,
          raw_model_name: obs.raw_model_name,
          measured_at: nowIso,
        };

        const existingScore = dedupScoreMap.get(dedupKey);
        if (!existingScore || shouldReplaceScoreRow(existingScore, candidate)) {
          dedupScoreMap.set(dedupKey, candidate);
        }
      }

      if (matchedBenchmarkRawIds.length > 0) {
        const uniqueRaw = [...new Set(matchedBenchmarkRawIds)];
        const { error: markBenchErr } = await supabase
          .from('unmapped_entities')
          .update({ status: 'mapped', last_seen_at: nowIso })
          .eq('origin_type', 'benchmark')
          .eq('source_slug', bResult.source)
          .eq('status', 'pending')
          .in('raw_id', uniqueRaw);
        assertNoError(markBenchErr, `Failed marking mapped benchmarks for ${bResult.source}`);
      }
    }

    if (benchmarkModelBatch.size > 0) {
      const { error: benchModelErr } = await supabase.rpc('upsert_models_batch', {
        p_models: [...benchmarkModelBatch.values()],
      });
      assertNoError(benchModelErr, 'upsert_models_batch failed (benchmarks)');
    }

    if (unmappedBatchMap.size > 0) {
      const { error: unmappedErr } = await supabase.rpc('upsert_unmapped_entities_batch', {
        p_items: [...unmappedBatchMap.values()],
      });
      assertNoError(unmappedErr, 'upsert_unmapped_entities_batch failed');
    }

    const candidates = [...dedupScoreMap.values()];
    if (candidates.length > 0) {
      const { data: acceptedScoreCount, error: scoreUpsertErr } = await supabase.rpc('upsert_benchmark_scores', {
        p_scores: candidates,
      });
      assertNoError(scoreUpsertErr, 'benchmark_scores upsert failed');
      benchmarksUpdated = typeof acceptedScoreCount === 'number' ? acceptedScoreCount : candidates.length;
    }

    // 3. Bulk recompute denormalized benchmark pillars & composite scores on `models`
    const [modelRowsList, allScores, activeProviderModelRows] = await Promise.all([
      readAllBenchmarkRows('Failed reading models for score rollup', (from, to) =>
        supabase
          .from('models')
          .select('canonical_id, display_name, context_window, supports_tools')
          .order('canonical_id')
          .range(from, to)
      ),
      readAllBenchmarkRows('Failed reading benchmark_scores for score rollup', (from, to) =>
        supabase
          .from('benchmark_scores')
          .select('canonical_id, source, metric_key, score')
          .order('canonical_id')
          .order('source')
          .order('metric_key')
          .range(from, to)
      ),
      readAllBenchmarkRows('Failed reading active provider models', (from, to) =>
        supabase
          .from('provider_availability')
          .select('canonical_id')
          .eq('is_available', true)
          .order('id')
          .range(from, to)
      ),
    ]);
    const activeCanonicalSet = new Set(activeProviderModelRows.map((row) => row.canonical_id));
    const scoresByModel = indexBenchmarkScores(allScores);

    let newLeaderCandidate: { id: string; name: string; score: number } | null = null;
    const bulkScoreUpdates: Array<Record<string, unknown>> = [];
    const cohortComposites = computeCohortCompositeScores(
      modelRowsList.map((model) => {
        const mScores = scoresByModel.get(model.canonical_id as string) ?? {};
        return {
          eci: mScores.eci_score,
          livebenchGlobal: mScores.livebench_global,
          bfclOverall: mScores.bfcl_overall,
        };
      })
    );

    for (let idx = 0; idx < modelRowsList.length; idx += 1) {
      const model = modelRowsList[idx]!;
      const cid = model.canonical_id as string;
      const mScores = scoresByModel.get(cid) ?? {};
      const composite = cohortComposites[idx] ?? { freebenchScore: null, coverageCount: 0 };

      if (
        activeCanonicalSet.has(cid) &&
        composite.freebenchScore !== null &&
        composite.coverageCount >= 2 &&
        (!newLeaderCandidate || composite.freebenchScore > newLeaderCandidate.score)
      ) {
        newLeaderCandidate = {
          id: cid,
          name: model.display_name as string,
          score: composite.freebenchScore,
        };
      }

      bulkScoreUpdates.push({
        canonical_id: cid,
        eci_score: mScores.eci_score ?? null,
        livebench_global: mScores.livebench_global ?? null,
        livebench_coding: mScores.livebench_coding ?? null,
        livebench_reasoning: mScores.livebench_reasoning ?? null,
        livebench_math: mScores.livebench_math ?? null,
        livebench_if: mScores.livebench_if ?? null,
        livebench_data: mScores.livebench_data ?? null,
        bfcl_overall: mScores.bfcl_overall ?? null,
        aider_polyglot: mScores.aider_polyglot ?? null,
        swebench_verified: mScores.swebench_verified ?? null,
        freebench_score: composite.freebenchScore,
        benchmark_coverage: composite.coverageCount,
      });
    }

    if (bulkScoreUpdates.length > 0) {
      const { error: bulkScoreErr } = await supabase.rpc('bulk_update_model_scores_guarded', {
        p_scores: bulkScoreUpdates,
      });
      assertNoError(bulkScoreErr, 'bulk_update_model_scores_guarded failed');
    }

    if (
      !isInitialSeed &&
      newLeaderCandidate &&
      previousLeaderId &&
      newLeaderCandidate.id !== previousLeaderId
    ) {
      const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data: recentLeaderRows, error: recentLeaderErr } = await supabase
        .from('availability_events')
        .select('canonical_id')
        .eq('event_type', 'new_leader')
        .gte('detected_at', sevenDaysAgoIso)
        .order('detected_at', { ascending: false })
        .limit(1);
      assertNoError(recentLeaderErr, 'Failed checking recent new_leader events');

      const lastRecentLeaderId = (recentLeaderRows?.[0]?.canonical_id as string | undefined) ?? null;
      if (lastRecentLeaderId !== newLeaderCandidate.id) {
        pendingEvents.push({
          event_type: 'new_leader',
          canonical_id: newLeaderCandidate.id,
          provider_slug: null,
          provider_model_id: null,
          freebench_score: newLeaderCandidate.score,
          headline: `${newLeaderCandidate.name} takes #1 on FreeBench (${newLeaderCandidate.score.toFixed(1)})`,
          summary_md: `**${newLeaderCandidate.name}** is now the highest-scoring free-tier model with a FreeBench composite score of **${newLeaderCandidate.score.toFixed(1)}**.`,
          published_channels: [],
        });
      }
    }

    // 3.5 Rotating canary probes (stalest 18 eligible endpoints) + 24h 429 report rollups
    const probeProviders = runProbes
      ? (Object.keys(getProvidersConfig()) as ProviderSlug[]).filter((slug) => hasProbeCredentials(slug))
      : [];
    if (probeProviders.length > 0) {
      const { data: probeCandidates, error: probeCandErr } = await supabase
        .from('provider_availability')
        .select('provider_slug, provider_model_id, last_probe_at')
        .eq('is_available', true)
        .in('provider_slug', probeProviders)
        .order('last_probe_at', { ascending: true, nullsFirst: true })
        .limit(240);
      assertNoError(probeCandErr, 'Failed reading probe candidates');

      const probeTargets = selectStalestProbeTargets(
        (probeCandidates ?? []).map((r) => ({
          provider_slug: r.provider_slug as ProviderSlug,
          provider_model_id: r.provider_model_id as string,
          last_probe_at: (r.last_probe_at as string | null) ?? null,
        })),
        60
      );

      const probeResults = await runRotatingCanaryProbes(probeTargets, 6);

      if (probeResults.length > 0) {
        const accountErrorProbes = probeResults.filter(isProbeAccountError);
        const validProbeResults = probeResults.filter((r) => !isProbeAccountError(r));

        if (accountErrorProbes.length > 0) {
          const seenProviders = new Set<string>();
          for (const p of accountErrorProbes) {
            if (seenProviders.has(p.provider_slug)) continue;
            seenProviders.add(p.provider_slug);
            const msg = `Canary probe skipped (account/billing): ${p.error_message ?? `HTTP ${p.http_status}`}`;
            errorLog.push({ provider: p.provider_slug, error: msg });
            logLine(`[Probe] ${p.provider_slug}: ${msg}`);
          }
        }

        const { error: resetPoisonedErr } = await supabase
          .from('provider_availability')
          .update({
            last_probe_ok: null,
            last_probe_status: null,
            uptime_7d: null,
            ttft_ms: null,
            tokens_per_sec: null,
          })
          .in('last_probe_status', [401, 402, 403]);
        assertNoError(resetPoisonedErr, 'Failed resetting poisoned provider_availability probe status');

        if (validProbeResults.length > 0) {
          const { error: probeInsertErr } = await supabase
            .from('endpoint_probes')
            .insert(validProbeResults);
          assertNoError(probeInsertErr, 'endpoint_probes insert failed');
        }

        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const probedStatsByProvider = new Map<
          ProviderSlug,
          { uptimes: number[]; reports: number }
        >();

        for (const probe of validProbeResults) {
          const key = `${probe.provider_slug}:${probe.provider_model_id}`;
          const countProbeSamples = () => supabase
            .from('endpoint_probes')
            .select('id', { count: 'exact', head: true })
            .eq('provider_slug', probe.provider_slug)
            .eq('provider_model_id', probe.provider_model_id)
            .gte('probed_at', sevenDaysAgo);
          const [failed, passed, reports] = await Promise.all([
            countProbeSamples().eq('ok', false).or('http_status.is.null,http_status.not.in.(401,402,403)'),
            countProbeSamples().eq('ok', true),
            supabase.from('rate_limit_reports')
              .select('id', { count: 'exact', head: true })
              .eq('provider_slug', probe.provider_slug)
              .eq('provider_model_id', probe.provider_model_id)
              .gte('reported_at', oneDayAgo),
          ]);
          assertNoError(failed.error, `Failed counting unsuccessful 7d probe samples for ${key}`);
          assertNoError(passed.error, `Failed counting successful 7d probe samples for ${key}`);
          assertNoError(reports.error, `Failed counting 24h rate limit reports for ${key}`);
          const passedCount = passed.count ?? 0;
          const totalCount = passedCount + (failed.count ?? 0);
          const uptime7d = totalCount > 0 ? Math.round((passedCount / totalCount) * 10_000) / 100 : null;

          const updatePayload: Record<string, unknown> = {
            last_probe_at: probe.probed_at,
            last_probe_ok: probe.ok,
            last_probe_status: probe.http_status,
            ttft_ms: probe.ttft_ms,
            tokens_per_sec: probe.tokens_per_sec,
            uptime_7d: uptime7d,
            rate_limit_reports_24h: reports.count ?? 0,
          };

          const { data: updatedProbeRows, error: probeUpdateErr } = await supabase
            .from('provider_availability')
            .update(updatePayload)
            .eq('provider_slug', probe.provider_slug)
            .eq('provider_model_id', probe.provider_model_id)
            .eq('is_available', true)
            .or(`last_probe_at.is.null,last_probe_at.lt.${probe.probed_at}`)
            .select('canonical_id');
          assertNoError(
            probeUpdateErr,
            `Failed updating probe telemetry for ${probe.provider_slug}:${probe.provider_model_id}`
          );
          for (const row of updatedProbeRows ?? []) touchedCanonicalIds.add(row.canonical_id);
          if (uptime7d !== null) {
            const bucket = probedStatsByProvider.get(probe.provider_slug) ?? {
              uptimes: [],
              reports: 0,
            };
            bucket.uptimes.push(uptime7d);
            bucket.reports += reports.count ?? 0;
            probedStatsByProvider.set(probe.provider_slug, bucket);
          }
        }

        const providersCfg = getProvidersConfig();
        const degradationAlerts: ProviderDegradationAlert[] = [];
        for (const [slug, stat] of probedStatsByProvider.entries()) {
          if (stat.uptimes.length < 2) continue;
          const avg =
            Math.round((stat.uptimes.reduce((a, b) => a + b, 0) / stat.uptimes.length) * 10) / 10;
          if (avg < 80) {
            degradationAlerts.push({
              provider: slug,
              displayName: providersCfg[slug]?.display_name ?? slug,
              avgUptime7d: avg,
              probedCount: stat.uptimes.length,
              rateLimitReports24h: stat.reports,
            });
          }
        }
        if (degradationAlerts.length > 0 && !flags.dryRun) {
          const channels = await dispatchProviderDegradationAlerts(degradationAlerts);
          logLine(
            `[Probe] Dispatched ${degradationAlerts.length} provider degradation alert(s) to [${channels.join(', ') || 'none'}]`
          );
        }

        const { error: pruneProbesErr } = await supabase
          .from('endpoint_probes')
          .delete()
          .lt('probed_at', sevenDaysAgo);
        assertNoError(pruneProbesErr, 'Failed pruning old endpoint_probes');

        const { error: prune429Err } = await supabase
          .from('rate_limit_reports')
          .delete()
          .lt('reported_at', sevenDaysAgo);
        assertNoError(prune429Err, 'Failed pruning old rate_limit_reports');
      }
    }

    // Enrich pending events with display names & composite scores and deduplicate 24h flapping
    let eventsToPublish = pendingEvents;
    if (pendingEvents.length > 0) {
      const modelMetaById = new Map<string, { displayName: string; freebenchScore: number | null }>();
      for (let idx = 0; idx < modelRowsList.length; idx += 1) {
        const model = modelRowsList[idx]!;
        const composite = cohortComposites[idx];
        modelMetaById.set(model.canonical_id as string, {
          displayName: model.display_name as string,
          freebenchScore: composite?.freebenchScore ?? null,
        });
      }

      for (const evt of pendingEvents) {
        const meta = modelMetaById.get(evt.canonical_id);
        if (evt.freebench_score == null && meta?.freebenchScore != null) {
          evt.freebench_score = meta.freebenchScore;
        }
        if (evt.event_type === 'model_dropped' && meta?.displayName) {
          evt.headline = `${meta.displayName} dropped from ${evt.provider_slug ?? 'free tier'} free tier`;
        }
      }

      const oneDayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: recentEvents, error: recentEventsErr } = await supabase
        .from('availability_events')
        .select('event_type, canonical_id, provider_slug')
        .gte('detected_at', oneDayAgoIso);
      assertNoError(recentEventsErr, 'Failed reading recent availability_events for dedup');

      const seenEventKeys = new Set(
        (recentEvents ?? []).map(
          (r) => `${r.event_type}:${r.canonical_id}:${(r.provider_slug as string | null) ?? ''}`
        )
      );
      eventsToPublish = pendingEvents.filter((evt) => {
        const key = `${evt.event_type}:${evt.canonical_id}:${evt.provider_slug ?? ''}`;
        if (seenEventKeys.has(key)) return false;
        seenEventKeys.add(key);
        return true;
      });
    }

    // 4. Upsert pulse items + deterministic FreeBench event URLs
    const pulseRows = [...pulseAggregate.items];
    const siteUrl = getSiteUrl();
    for (const evt of eventsToPublish.slice(0, 5)) {
      const modelQuery = evt.provider_model_id
        ? `&model=${encodeURIComponent(evt.provider_model_id)}`
        : '';
      const url = `${siteUrl}/models/${encodeURIComponent(
        evt.canonical_id
      )}?event=${encodeURIComponent(evt.event_type)}&provider=${encodeURIComponent(
        evt.provider_slug ?? 'overall'
      )}${modelQuery}`;
      pulseRows.push({
        source_id: 'freebench-radar',
        source_name: 'FreeBench Radar',
        source_handle: null,
        source_type: 'freebench_event',
        category_tags: [evt.event_type, evt.provider_slug ?? 'leaderboard'].filter(Boolean),
        title: evt.headline,
        summary: evt.summary_md.replace(/[*`]/g, ''),
        url,
        published_at: new Date().toISOString(),
      });
    }

    const dedupedPulseRows = dedupePulseItemsByUrl(pulseRows);
    if (dedupedPulseRows.length > 0) {
      const { error: pulseErr } = await supabase
        .from('pulse_items')
        .upsert(dedupedPulseRows, { onConflict: 'url' });
      assertNoError(pulseErr, 'pulse_items upsert failed');
      pulseItemsAdded = dedupedPulseRows.length;
    }

    // 5. Persist availability events & dispatch webhooks
    if (eventsToPublish.length > 0) {
      const channels = await dispatchAvailabilityEvents(eventsToPublish);
      const { error: evtErr } = await supabase.from('availability_events').insert(
        eventsToPublish.map((evt) => ({
          ...evt,
          published_channels: channels,
        }))
      );
      assertNoError(evtErr, 'availability_events insert failed');
    }

    if (keyExpiredAlerts.length > 0) {
      await dispatchKeyExpiredAlerts(keyExpiredAlerts);
    }

    // 6. Free-tier storage pruning: keep 300 newest pulse_items and 90d of sync_runs
    const { data: oldPulseIds, error: oldPulseErr } = await supabase
      .from('pulse_items')
      .select('id')
      .order('published_at', { ascending: false })
      .range(300, 1000);
    assertNoError(oldPulseErr, 'Failed reading old pulse_items');

    if (oldPulseIds && oldPulseIds.length > 0) {
      const { error: prunePulseErr } = await supabase
        .from('pulse_items')
        .delete()
        .in(
          'id',
          oldPulseIds.map((r) => r.id as number)
        );
      assertNoError(prunePulseErr, 'Failed pruning old pulse_items');
    }

    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const { error: pruneSyncErr } = await supabase
      .from('sync_runs')
      .delete()
      .lt('started_at', ninetyDaysAgo);
    assertNoError(pruneSyncErr, 'Failed pruning old sync_runs');

    const { count: activeCount, error: activeCountErr } = await supabase
      .from('provider_availability')
      .select('id', { count: 'exact', head: true })
      .eq('is_available', true);
    assertNoError(activeCountErr, 'Failed counting active offerings');

    try {
      await triggerIsrRevalidation([...touchedCanonicalIds]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Revalidation failed';
      errorLog.push({ source: 'orchestrator', error: message });
      logLine(`[ISR] ${message}`);
    }

    const finalStatus =
      errorLog.length === 0
        ? 'success'
        : providersSucceeded > 0 || benchmarksUpdated > 0 || pulseItemsAdded > 0
          ? 'partial'
          : 'failed';

    const completedAt = new Date().toISOString();
    const lastSuccessfulAt = finalStatus === 'success' ? completedAt : previousSuccessfulAt;
    const { error: finishErr } = await supabase
      .from('sync_runs')
      .update({
        completed_at: completedAt,
        status: finalStatus,
        providers_succeeded: providersSucceeded,
        providers_failed: providersFailed,
        models_active: activeCount ?? 0,
        benchmarks_updated: benchmarksUpdated,
        pulse_items_added: pulseItemsAdded,
        error_log: errorLog,
      })
      .eq('id', syncRunId);
    assertNoError(finishErr, 'Failed finalizing sync_runs');

    logLine(
      `[Sync Complete] status=${finalStatus} providers_ok=${providersSucceeded} providers_failed=${providersFailed} active_models=${activeCount ?? 0} benchmarks_updated=${benchmarksUpdated} pulse_items=${pulseItemsAdded}`
    );
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, formatSyncStepSummary({
        status: finalStatus,
        providersSucceeded,
        providersFailed,
        benchmarksUpdated,
        pulseItemsAdded,
        errorCount: errorLog.length,
        lastSuccessfulAt,
      }));
    }
    if (shouldFailSyncProcess(flags.failOnPartial, finalStatus)) {
      process.exitCode = 1;
    }
  } catch (error) {
    const message = formatErrorMessage(error);
    errorLog.push({ source: 'orchestrator', error: message });
    await supabase
      .from('sync_runs')
      .update({
        completed_at: new Date().toISOString(),
        status: 'failed',
        providers_succeeded: providersSucceeded,
        providers_failed: providersFailed,
        benchmarks_updated: benchmarksUpdated,
        pulse_items_added: pulseItemsAdded,
        error_log: errorLog,
      })
      .eq('id', syncRunId);
    throw error;
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  process.stderr.write(`Sync failed: ${message}\n`);
  process.exitCode = 1;
});
