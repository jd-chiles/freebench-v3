import { preferAvailable, providerCooldown, recentFailures, scheduledBatch } from '@/lib/evals/scheduling';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCalibrationReport,
  evaluateModel,
} from '@/lib/evals/runner';
import { buildEvalSuite, getCurrentSeedTag } from '@/lib/evals/suite';
import { readAllBenchmarkRows } from '@/lib/benchmarks/rollup';
import { FB_EVAL_SUITE_VERSION, type CompletedModelEvalSummary, type ModelEvalSummary } from '@/lib/evals/types';
import { classifyEvalRunOutcome, EVAL_LIMIT_MAX, EVAL_SWEEP_LIMIT_MAX, parseBoundedInteger, parseBoundedLimit, shouldFailOnEmptyEval } from '@/lib/evals/cli';
import { parseEnvFile } from '@/lib/keys/manager';
import { shutdownLangfuseTracing } from '@/lib/evals/langfuse';
import { prioritizeUnscoredModels } from '@/lib/leaderboard/display';
import { getProvidersConfig } from '@/lib/providers/types';
import { getSiteUrl } from '@/lib/site';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import type { LeaderboardModel, ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

interface EvalCliFlags {
  dryRun: boolean;
  calibrate: boolean;
  unscored: boolean;
  frontier: boolean;
  sweep: boolean;
  write: boolean;
  verbose: boolean;
  allowEmpty: boolean;
  modelFilter: string | null;
  providerFilter: ProviderSlug | null;
  limit: number | null;
  maxMinutes: number;
  seedTag: string;
  delayMs: number;
  timeoutMs: number;
}

const PREFERRED_EVAL_PROVIDERS: ReadonlyArray<ProviderSlug> = [
  'groq',
  'google',
  'openrouter',
  'kilo',
  'nvidia',
  'mistral',
  'cerebras',
  'cloudflare',
  'sambanova',
  'cohere',
  'chutes',
  'siliconflow',
  'zai',
  'pollinations',
  'ovhcloud',
];

/** Default per-request timeout (ms) for eval provider calls. */
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;

function out(line: string): void {
  process.stdout.write(`${line}\n`);
}

function reportOutcome(status: string, counts: { candidates: number; completed: number; aborted: number }): void {
  const batch = process.env.FB_EVAL_BATCH;
  const prefix = batch === 'frontier' || batch === 'unscored' ? batch + '_' : '';
  const message = `FB-Eval status: ${status} | candidates=${counts.candidates}, completed=${counts.completed}, aborted=${counts.aborted}`;
  out(message);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${prefix}status=${status}\n${prefix}candidates=${counts.candidates}\n${prefix}completed=${counts.completed}\n${prefix}aborted=${counts.aborted}\n`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### FB-Eval ${prefix.slice(0, -1)}\n\n${message}\n`);
  }
}

function loadEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const parsed = parseEnvFile(fs.readFileSync(envPath, 'utf8'));
  for (const [k, v] of Object.entries(parsed)) {
    if (!process.env[k] && v) {
      process.env[k] = v;
    }
  }
}

function parseFlags(argv: string[]): EvalCliFlags {
  const args = argv.slice(2);
  let dryRun = false;
  let calibrate = false;
  let unscored = false;
  let frontier = false;
  let sweep = false;
  let write = false;
  let verbose = false;
  let allowEmpty = false;
  let modelFilter: string | null = null;
  let providerFilter: ProviderSlug | null = null;
  let limit: number | null = null;
  let maxMinutes = 18;
  let seedTag = getCurrentSeedTag();
  let delayMs = 400;
  let timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS;

  for (const arg of args) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--calibrate') calibrate = true;
    else if (arg === '--unscored') unscored = true;
    else if (arg === '--frontier') frontier = true;
    else if (arg === '--sweep') sweep = true;
    else if (arg === '--write') write = true;
    else if (arg === '--verbose') verbose = true;
    else if (arg === '--allow-empty') allowEmpty = true;
    else if (arg.startsWith('--model=')) modelFilter = arg.slice('--model='.length).trim();
    else if (arg.startsWith('--provider=')) {
      const provider = arg.slice('--provider='.length).trim();
      if (!Object.hasOwn(getProvidersConfig(), provider)) throw new Error(`Unknown provider '${provider}'.`);
      providerFilter = provider as ProviderSlug;
    } else if (arg.startsWith('--limit=')) {
      limit = parseBoundedLimit(arg.slice('--limit='.length), EVAL_LIMIT_MAX, 'Model limit');
    } else if (arg.startsWith('--max-minutes=')) {
      maxMinutes = parseBoundedInteger(arg.slice('--max-minutes='.length), 1, 30, 'Max minutes');
    } else if (arg.startsWith('--seed=')) {
      const candidateSeed = arg.slice('--seed='.length).trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(candidateSeed)) throw new Error('Seed must use YYYY-MM format.');
      seedTag = candidateSeed;
    } else if (arg.startsWith('--delay=')) {
      delayMs = parseBoundedInteger(arg.slice('--delay='.length), 0, 30_000, 'Delay');
    } else if (arg.startsWith('--timeout-ms=')) {
      timeoutMs = parseBoundedInteger(arg.slice('--timeout-ms='.length), 1, 180_000, 'Timeout');
    } else throw new Error(`Unknown eval argument '${arg}'.`);
  }

  if (limit !== null && limit > (sweep ? EVAL_SWEEP_LIMIT_MAX : EVAL_LIMIT_MAX)) {
    throw new Error(`Model limit must not exceed ${sweep ? EVAL_SWEEP_LIMIT_MAX : EVAL_LIMIT_MAX} for this mode.`);
  }
  if (modelFilter && !/^[a-z0-9][a-z0-9._:-]{0,199}$/i.test(modelFilter)) {
    throw new Error('Model must be a valid canonical model ID.');
  }

  if (!dryRun && !calibrate && !unscored && !frontier && !sweep && !modelFilter) {
    unscored = true;
  }

  return {
    dryRun,
    calibrate,
    unscored,
    frontier,
    sweep,
    write,
    verbose,
    allowEmpty,
    modelFilter,
    providerFilter,
    limit,
    maxMinutes,
    seedTag,
    delayMs,
    timeoutMs,
  };
}

function hasEvalCredentials(slug: ProviderSlug): boolean {
  if (slug === 'pollinations' || slug === 'kilo' || slug === 'ovhcloud') return true;
  const cfg = getProvidersConfig()[slug];
  if (!cfg || cfg.access_mode === 'harness_only') return false;
  if (slug === 'cloudflare') {
    return Boolean(
      process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim()
    );
  }
  return Boolean(process.env[cfg.env_var]?.trim());
}

function rankEligibleOfferings(
  offerings: ProviderOffering[],
  providerFilter: ProviderSlug | null,
  excludedProviders?: ReadonlySet<ProviderSlug>
): ProviderOffering[] {
  const eligible = offerings.filter((o) => {
    if (providerFilter && o.provider_slug !== providerFilter) return false;
    if (excludedProviders?.has(o.provider_slug)) return false;
    if (typeof o.uptime_7d === 'number' && o.uptime_7d < 15) return false;
    return hasEvalCredentials(o.provider_slug);
  });

  eligible.sort((a, b) => {
    const idxA = PREFERRED_EVAL_PROVIDERS.indexOf(a.provider_slug);
    const idxB = PREFERRED_EVAL_PROVIDERS.indexOf(b.provider_slug);
    return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
  });
  return eligible;
}

function pickBestOffering(
  offerings: ProviderOffering[],
  providerFilter: ProviderSlug | null
): ProviderOffering | null {
  return rankEligibleOfferings(offerings, providerFilter)[0] ?? null;
}

async function loadRecentFailures(): Promise<Set<string>> {
  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { data, error } = await getSupabaseAdminClient()
    .from('eval_runs')
    .select('provider_slug,provider_model_id,overall_score')
    .gte('evaluated_at', since)
    .order('evaluated_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(500);
  if (error) throw new Error('Failed reading recent evaluation history: ' + error.message);
  return recentFailures(data);
}

async function fetchLiveModels(): Promise<LeaderboardModel[]> {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    const supabase = getSupabaseAdminClient();
    return readAllBenchmarkRows<LeaderboardModel>('Failed reading v_leaderboard_models', (from, to) => supabase
      .from('v_leaderboard_models')
      .select('*')
      .order('freebench_score', { ascending: false, nullsFirst: false })
      .order('canonical_id')
      .range(from, to));
  }

  const siteUrl = getSiteUrl();
  const res = await fetch(`${siteUrl}/api/v1/models`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`Failed fetching ${siteUrl}/api/v1/models (HTTP ${res.status})`);
  }
  const payload = (await res.json()) as { models?: LeaderboardModel[] };
  return payload.models ?? [];
}

function needsCurrentEval(model: LeaderboardModel, seedTag: string): boolean {
  return model.fb_eval_score == null ||
    model.fb_eval_version !== `${FB_EVAL_SUITE_VERSION}:${seedTag}`;
}

function prioritizeFrontierModels(
  models: LeaderboardModel[],
  providerFilter: ProviderSlug | null,
  seedTag: string,
): LeaderboardModel[] {
  return [...models]
    .filter(
      (m) =>
        typeof m.freebench_score === 'number' &&
        needsCurrentEval(m, seedTag) &&
        rankEligibleOfferings(m.providers, providerFilter).length > 0
    )
    .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0));
}

function prioritizeSweepModels(
  models: LeaderboardModel[],
  providerFilter: ProviderSlug | null,
  seedTag: string,
): LeaderboardModel[] {
  const frontier = prioritizeFrontierModels(models, providerFilter, seedTag);
  const stealth = prioritizeUnscoredModels(models).filter(
    (m) => needsCurrentEval(m, seedTag) && rankEligibleOfferings(m.providers, providerFilter).length > 0
  );
  const regradeFallback = [...models]
    .filter(
      (m) =>
        needsCurrentEval(m, seedTag) && rankEligibleOfferings(m.providers, providerFilter).length > 0
    )
    .sort((a, b) => (b.fb_eval_tools ?? 0) - (a.fb_eval_tools ?? 0));
  const seen = new Set<string>();
  const combined: LeaderboardModel[] = [];
  for (const m of [...frontier, ...stealth, ...regradeFallback]) {
    if (seen.has(m.canonical_id)) continue;
    seen.add(m.canonical_id);
    combined.push(m);
  }
  return combined;
}

function selectStratifiedAnchors(
  models: LeaderboardModel[],
  limit: number,
  providerFilter: ProviderSlug | null
): Array<{ model: LeaderboardModel; offering: ProviderOffering }> {
  const eligible = models
    .filter((m) => typeof m.freebench_score === 'number')
    .map((model) => ({ model, offering: pickBestOffering(model.providers, providerFilter) }))
    .filter(
      (item): item is { model: LeaderboardModel; offering: ProviderOffering } =>
        item.offering !== null
    )
    .sort((a, b) =>
      (b.model.freebench_score ?? 0) - (a.model.freebench_score ?? 0) ||
      a.model.canonical_id.localeCompare(b.model.canonical_id)
    );

  if (eligible.length <= limit) return eligible;

  const selected: Array<{ model: LeaderboardModel; offering: ProviderOffering }> = [];
  for (let i = 0; i < limit; i += 1) {
    const idx = Math.round((i * (eligible.length - 1)) / Math.max(1, limit - 1));
    const candidate = eligible[idx];
    if (candidate && !selected.some((s) => s.model.canonical_id === candidate.model.canonical_id)) {
      selected.push(candidate);
    }
  }
  for (const fallback of eligible) {
    if (!selected.some((s) => s.model.canonical_id === fallback.model.canonical_id)) {
      selected.push(fallback);
    }
  }
  return selected;
}

async function revalidateLeaderboard(canonicalIds: string[]): Promise<void> {
  if (canonicalIds.length === 0) return;
  const hasSiteConfig = Boolean(
    process.env.SITE_URL?.trim() ||
      process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  );
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!hasSiteConfig || !secret) {
    if (process.env.GITHUB_ACTIONS === 'true') throw new Error('Missing eval revalidation configuration');
    return;
  }

  const siteUrl = getSiteUrl();
  const response = await fetch(`${siteUrl}/api/revalidate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({ canonicalIds }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Scores saved, but site revalidation returned HTTP ${response.status}`);
}

async function persistEvalRun(summary: ModelEvalSummary): Promise<void> {
  const supabase = getSupabaseAdminClient();
  const run = {
    canonical_id: summary.canonicalId,
    provider_slug: summary.providerSlug,
    provider_model_id: summary.providerModelId,
    suite_version: summary.suiteVersion,
    seed_tag: summary.seedTag,
    overall_score: summary.overallScore,
    coding_score: summary.pillarScores.coding,
    tools_score: summary.pillarScores.tools,
    if_score: summary.pillarScores.if,
    reasoning_score: summary.pillarScores.reasoning,
    passed_count: summary.passedCount,
    total_count: summary.totalCount,
    avg_latency_ms: summary.avgLatencyMs,
    prompt_results: summary.promptResults,
    evaluated_at: summary.evaluatedAt,
    source_revision: process.env.GITHUB_SHA || null,
    workflow_run_id: process.env.GITHUB_RUN_ID || null,
    workflow_run_attempt: process.env.GITHUB_RUN_ATTEMPT || null,
  };

  const { error } = await supabase.rpc('record_fb_eval_run', { p_run: run });
  if (error) throw new Error('Eval persistence failed: ' + error.message);
}
async function main(): Promise<void> {
  loadEnvLocal();
  const flags = parseFlags(process.argv);
  const suite = buildEvalSuite(flags.seedTag);

  if (flags.dryRun) {
    out(`\n=== FB-Eval ${FB_EVAL_SUITE_VERSION} Self-Test (seed: ${flags.seedTag}) ===`);
    let passed = 0;
    for (const prompt of suite) {
      let res;
      if (prompt.runMultiTurn && prompt.referenceTurns) {
        let turnIdx = 0;
        const turns = prompt.referenceTurns;
        const multiRes = await prompt.runMultiTurn(async () => {
          const text = turns[turnIdx] ?? '';
          turnIdx += 1;
          return { text, latencyMs: 1 };
        });
        res = multiRes.grade;
      } else {
        res = await prompt.grade(prompt.referenceAnswer);
      }
      if (res.passed) passed += 1;
      out(
        `  ${res.passed ? 'PASS' : 'FAIL'} [${prompt.pillar.padEnd(9)}] ${prompt.id.padEnd(32)} | ${res.detail}`
      );
    }
    out(`\nResult: ${passed}/${suite.length} reference solutions passed.`);
    if (passed !== suite.length) {
      process.exitCode = 1;
    }
    return;
  }

  if (flags.write) getSupabaseAdminClient();

  const activeProviders = PREFERRED_EVAL_PROVIDERS.filter((slug) => hasEvalCredentials(slug));
  out(`Active eval providers: ${activeProviders.join(', ') || 'none'}`);

  const models = await fetchLiveModels();
  const candidates: LeaderboardModel[] = [];
  const maxTargets = flags.modelFilter
    ? 1
    : flags.limit ?? (flags.sweep ? EVAL_SWEEP_LIMIT_MAX : flags.calibrate ? EVAL_LIMIT_MAX : 3);

  if (flags.modelFilter) {
    const found = models.find((m) => m.canonical_id === flags.modelFilter);
    if (!found) {
      throw new Error(`Model '${flags.modelFilter}' not found in live catalog`);
    }
    if (rankEligibleOfferings(found.providers, flags.providerFilter).length === 0) {
      reportOutcome('no_eligible', { candidates: 0, completed: 0, aborted: 0 });
      throw new Error(`No eligible Direct API credentials for '${flags.modelFilter}'.`);
    }
    candidates.push(found);
  } else if (flags.calibrate) {
    for (const anchor of selectStratifiedAnchors(models, maxTargets, flags.providerFilter)) {
      candidates.push(anchor.model);
    }
  } else if (flags.frontier) {
    candidates.push(...prioritizeFrontierModels(models, flags.providerFilter, flags.seedTag));
  } else if (flags.sweep) {
    candidates.push(...prioritizeSweepModels(models, flags.providerFilter, flags.seedTag));
  } else {
    candidates.push(...prioritizeUnscoredModels(models).filter((model) =>
      rankEligibleOfferings(model.providers, flags.providerFilter).length > 0
    ));
  }

  if (candidates.length === 0) {
    out('No eligible models matched the criteria/credentials.');
    reportOutcome('no_eligible', { candidates: 0, completed: 0, aborted: 0 });
    return;
  }

  const scheduled = flags.write && process.env.GITHUB_EVENT_NAME === 'schedule' && !flags.modelFilter && !flags.calibrate;
  const failures = scheduled ? await loadRecentFailures() : new Set<string>();
  const batch = scheduled
    ? scheduledBatch(candidates, (model) => rankEligibleOfferings(model.providers, flags.providerFilter), failures, maxTargets)
    : candidates.slice(0, maxTargets);
  const selectedCandidateCount = batch.length;

  out(
    `\nRunning FB-Eval ${FB_EVAL_SUITE_VERSION} (seed=${flags.seedTag}, prompts=${suite.length}, target=${maxTargets})...\n`
  );

  const summaries: CompletedModelEvalSummary[] = [];
  const abortedSummaries: ModelEvalSummary[] = [];
  let abortedCount = 0;
  const anchorPairs: Array<{
    canonicalId: string;
    freebenchScore: number;
    evalSummary: CompletedModelEvalSummary;
  }> = [];
  const startedAt = Date.now();
  const maxDurationMs = flags.maxMinutes * 60_000;
  const cooledDownProviders = new Set<ProviderSlug>();
  let attempts = 0;
  const maxAttempts = flags.sweep ? Math.max(maxTargets * 3, 40) : Math.max(maxTargets * 5, 16);

  for (const model of batch) {
    if (summaries.length >= maxTargets || attempts >= maxAttempts) break;
    if (Date.now() - startedAt >= maxDurationMs) {
      out(`\nSoft time budget reached (${flags.maxMinutes}m); stopping cleanly.`);
      break;
    }

    const offerings = rankEligibleOfferings(
      model.providers,
      flags.providerFilter,
      cooledDownProviders
    );
    if (offerings.length === 0) continue;

    for (const offering of preferAvailable(offerings, failures)) {
      if (attempts >= maxAttempts) break;
      const remainingMs = maxDurationMs - (Date.now() - startedAt);
      if (remainingMs < 60_000) {
        out(`\nSoft time budget reached (${flags.maxMinutes}m); stopping cleanly.`);
        break;
      }
      attempts += 1;

      out(
        `-> Evaluating ${model.canonical_id} via ${offering.provider_slug}:${offering.provider_model_id}...`
      );
      const summary = await evaluateModel(
        {
          canonical_id: model.canonical_id,
          provider_slug: offering.provider_slug,
          provider_model_id: offering.provider_model_id,
        },
        suite,
        {
          seedTag: flags.seedTag,
          delayMs: flags.delayMs,
          timeoutMs: flags.timeoutMs,
          maxDurationMs: flags.modelFilter ? remainingMs : Math.min(8 * 60_000, remainingMs),
        }
      );

      if (summary.aborted) {
        abortedCount += 1;
        const category = summary.abortReason.match(/\bHTTP \d{3}\b/)?.[0]
          ?? (/time budget|timed out/i.test(summary.abortReason) ? 'timeout' : 'provider error');
        out(`   ABORTED (${category})`);
        if (process.env.GITHUB_STEP_SUMMARY) {
          fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${offering.provider_slug} aborted (${category})\n`);
        }
        if (flags.write && summary.promptResults.length > 0) {
          await persistEvalRun(summary);
          abortedSummaries.push(summary);
          const attemptedCount = summary.promptResults.filter((result) => result.attempted !== false).length;
          out(`   Recorded aborted attempt (${attemptedCount}/${summary.totalCount} attempted) in eval_runs.`);
        }
        if (providerCooldown(summary.abortReason)) {
          cooledDownProviders.add(offering.provider_slug);
          out(`   Cooling down provider '${offering.provider_slug}' for remainder of run.`);
        }
        continue;
      }

      summaries.push(summary);

      if (typeof model.freebench_score === 'number') {
        anchorPairs.push({
          canonicalId: model.canonical_id,
          freebenchScore: model.freebench_score,
          evalSummary: summary,
        });
      }

      out(
        `   Score: ${summary.overallScore.toFixed(1)} (${summary.passedCount}/${summary.totalCount}) | Code ${summary.pillarScores.coding.toFixed(0)} · Tools ${summary.pillarScores.tools.toFixed(0)} · IFEval ${summary.pillarScores.if.toFixed(0)} · Logic ${summary.pillarScores.reasoning.toFixed(0)} | avg=${summary.avgLatencyMs ?? '-'}ms`
      );
      const missed = summary.promptResults.filter((r) => r.score < 1);
      if (missed.length > 0) {
        out(
          `   Missed/Partial: ${missed.map((r) => `${r.promptId}(${r.score.toFixed(2)})`).join(', ')}`
        );
      }
      if (flags.verbose) {
        for (const r of summary.promptResults) {
          out(
            `     - ${r.promptId.padEnd(32)} score=${r.score.toFixed(2)} | ${r.detail}${r.error ? ` | err=${r.error}` : ''}`
          );
        }
      }
      if (flags.write) {
        await persistEvalRun(summary);
        out(`   Persisted ${summary.canonicalId} to Supabase.`);
      }
      break;
    }
  }

  if ((flags.calibrate || flags.frontier || flags.sweep) && anchorPairs.length >= 2) {
    const report = buildCalibrationReport(anchorPairs);
    out('\n=== Anchor Calibration Report ===');
    out(
      `Anchors: ${report.anchorCount} | Spearman rho: ${report.spearmanRho ?? 'n/a'} | Pearson r: ${report.pearsonR ?? 'n/a'}`
    );
    for (const a of report.anchors) {
      out(
        `  ${a.canonicalId.padEnd(28)} FreeBench=${a.freebenchScore.toFixed(1)} | FB-Eval=${a.evalScore.toFixed(1)} (${a.passedCount}/${a.totalCount})`
      );
    }
  }

  if (flags.write) {
    const touchedIds = Array.from(
      new Set([...summaries, ...abortedSummaries].map((s) => s.canonicalId))
    );
    if (touchedIds.length > 0) {
      await revalidateLeaderboard(touchedIds);
    }
    out(
      `\nPersisted ${summaries.length} completed and ${abortedSummaries.length} aborted FB-Eval run(s) to Supabase.`
    );
  } else {
    out('\nDry/local mode: pass --write to persist results to Supabase.');
  }
  const runStatus = classifyEvalRunOutcome({
    candidateCount: selectedCandidateCount,
    completedCount: summaries.length,
  });
  reportOutcome(runStatus, {
    candidates: selectedCandidateCount,
    completed: summaries.length,
    aborted: abortedCount,
  });
  if (shouldFailOnEmptyEval(runStatus, flags.allowEmpty)) {
    throw new Error('FB-Eval selected eligible candidates but produced no completed results.');
  }
  if (runStatus === 'aborted' && flags.allowEmpty) {
    out('No completed evaluations; aborted attempts remain recorded for provider-health review.');
  }
}

main().then(() => shutdownLangfuseTracing()).catch((error) => {
  const msg = error instanceof Error ? error.stack || error.message : String(error);
  process.stderr.write(`FB-Eval failed: ${msg}\n`);
  process.exitCode = 1;
  void shutdownLangfuseTracing();
});
