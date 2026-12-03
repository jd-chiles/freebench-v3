import fs from 'node:fs';
import path from 'node:path';
import {
  buildCalibrationReport,
  evaluateModel,
} from '@/lib/evals/runner';
import { buildEvalSuite, getCurrentSeedTag } from '@/lib/evals/suite';
import { FB_EVAL_SUITE_VERSION, type ModelEvalSummary } from '@/lib/evals/types';
import { parseEnvFile } from '@/lib/keys/manager';
import { shutdownLangfuseTracing } from '@/lib/evals/langfuse';
import { prioritizeUnscoredModels } from '@/lib/leaderboard/display';
import { getProvidersConfig } from '@/lib/providers/types';
import { computeAgenticCodingScore } from '@/lib/scoring/composite';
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
    else if (arg.startsWith('--model=')) modelFilter = arg.slice('--model='.length).trim();
    else if (arg.startsWith('--provider=')) {
      providerFilter = arg.slice('--provider='.length).trim() as ProviderSlug;
    } else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (Number.isFinite(n) && n > 0) limit = Math.floor(n);
    } else if (arg.startsWith('--max-minutes=')) {
      const n = Number(arg.slice('--max-minutes='.length));
      if (Number.isFinite(n) && n > 0) maxMinutes = Math.floor(n);
    } else if (arg.startsWith('--seed=')) {
      seedTag = arg.slice('--seed='.length).trim() || seedTag;
    } else if (arg.startsWith('--delay=')) {
      const n = Number(arg.slice('--delay='.length));
      if (Number.isFinite(n) && n >= 0) delayMs = Math.floor(n);
    } else if (arg.startsWith('--timeout-ms=')) {
      const n = Number(arg.slice('--timeout-ms='.length));
      if (Number.isFinite(n) && n > 0) timeoutMs = Math.floor(n);
    }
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

function isRateLimitAbort(reason?: string): boolean {
  return Boolean(
    reason && /\bHTTP\s+(401|402)\b|429|rate.?limit|quota|payment_method_required/i.test(reason)
  );
}

async function fetchLiveModels(): Promise<LeaderboardModel[]> {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from('v_leaderboard_models')
      .select('*')
      .order('freebench_score', { ascending: false, nullsFirst: false });
    if (error) {
      throw new Error(`Failed reading v_leaderboard_models: ${error.message}`);
    }
    return (data ?? []) as LeaderboardModel[];
  }

  const siteUrl = getSiteUrl();
  const res = await fetch(`${siteUrl}/api/v1/models`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    throw new Error(`Failed fetching ${siteUrl}/api/v1/models (HTTP ${res.status})`);
  }
  const payload = (await res.json()) as { models?: LeaderboardModel[] };
  return payload.models ?? [];
}

function needsEvalOrCodeRegrade(m: LeaderboardModel): boolean {
  if (m.fb_eval_score == null) return true;
  return (
    m.fb_eval_coding === 0 &&
    ((m.fb_eval_tools ?? 0) >= 50 || (m.fb_eval_reasoning ?? 0) >= 50)
  );
}

function prioritizeFrontierModels(
  models: LeaderboardModel[],
  providerFilter: ProviderSlug | null
): LeaderboardModel[] {
  return [...models]
    .filter(
      (m) =>
        typeof m.freebench_score === 'number' &&
        needsEvalOrCodeRegrade(m) &&
        rankEligibleOfferings(m.providers, providerFilter).length > 0
    )
    .sort((a, b) => (b.freebench_score ?? 0) - (a.freebench_score ?? 0));
}

function prioritizeSweepModels(
  models: LeaderboardModel[],
  providerFilter: ProviderSlug | null
): LeaderboardModel[] {
  const frontier = prioritizeFrontierModels(models, providerFilter);
  const stealth = prioritizeUnscoredModels(models).filter(
    (m) => needsEvalOrCodeRegrade(m) && rankEligibleOfferings(m.providers, providerFilter).length > 0
  );
  const regradeFallback = [...models]
    .filter(
      (m) =>
        needsEvalOrCodeRegrade(m) && rankEligibleOfferings(m.providers, providerFilter).length > 0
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
    .sort((a, b) => (b.model.freebench_score ?? 0) - (a.model.freebench_score ?? 0));

  const unscored = eligible.filter((item) => item.model.fb_eval_score == null);
  const scored = eligible.filter((item) => item.model.fb_eval_score != null);
  const ordered = [...unscored, ...scored];

  if (ordered.length <= limit) return ordered;

  const selected: Array<{ model: LeaderboardModel; offering: ProviderOffering }> = [];
  const pool = unscored.length >= limit ? unscored : ordered;
  for (let i = 0; i < limit; i += 1) {
    const idx = Math.round((i * (pool.length - 1)) / Math.max(1, limit - 1));
    const candidate = pool[idx];
    if (candidate && !selected.some((s) => s.model.canonical_id === candidate.model.canonical_id)) {
      selected.push(candidate);
    }
  }
  for (const fallback of ordered) {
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
  if (!hasSiteConfig || !secret) return;

  const siteUrl = getSiteUrl();
  await fetch(`${siteUrl}/api/revalidate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({ canonicalIds }),
  }).catch(() => { });
}

async function persistEvalRunRows(summaries: ModelEvalSummary[]): Promise<void> {
  if (summaries.length === 0) return;
  const supabase = getSupabaseAdminClient();
  const runRows = summaries.map((s) => ({
    canonical_id: s.canonicalId,
    provider_slug: s.providerSlug,
    provider_model_id: s.providerModelId,
    suite_version: s.suiteVersion,
    seed_tag: s.seedTag,
    overall_score: s.overallScore,
    coding_score: s.pillarScores.coding,
    tools_score: s.pillarScores.tools,
    if_score: s.pillarScores.if,
    reasoning_score: s.pillarScores.reasoning,
    passed_count: s.passedCount,
    total_count: s.totalCount,
    avg_latency_ms: s.avgLatencyMs,
    prompt_results: s.promptResults,
    evaluated_at: s.evaluatedAt,
  }));
  const { error: runErr } = await supabase.from('eval_runs').insert(runRows);
  if (runErr) throw new Error(`eval_runs insert failed: ${runErr.message}`);
}

async function persistEvalSummaries(
  summaries: ModelEvalSummary[],
  options: { revalidate?: boolean } = {}
): Promise<void> {
  if (summaries.length === 0) return;
  const supabase = getSupabaseAdminClient();

  await persistEvalRunRows(summaries);

  const scoreRows = summaries.flatMap((s) => [
    {
      canonical_id: s.canonicalId,
      source: 'freebench_eval',
      metric_key: 'fb_eval_score',
      score: s.overallScore,
      release_tag: `${s.suiteVersion}:${s.seedTag}`,
      raw_model_name: s.providerModelId,
      measured_at: s.evaluatedAt,
    },
    {
      canonical_id: s.canonicalId,
      source: 'freebench_eval',
      metric_key: 'fb_eval_coding',
      score: s.pillarScores.coding,
      release_tag: `${s.suiteVersion}:${s.seedTag}`,
      raw_model_name: s.providerModelId,
      measured_at: s.evaluatedAt,
    },
    {
      canonical_id: s.canonicalId,
      source: 'freebench_eval',
      metric_key: 'fb_eval_tools',
      score: s.pillarScores.tools,
      release_tag: `${s.suiteVersion}:${s.seedTag}`,
      raw_model_name: s.providerModelId,
      measured_at: s.evaluatedAt,
    },
    {
      canonical_id: s.canonicalId,
      source: 'freebench_eval',
      metric_key: 'fb_eval_if',
      score: s.pillarScores.if,
      release_tag: `${s.suiteVersion}:${s.seedTag}`,
      raw_model_name: s.providerModelId,
      measured_at: s.evaluatedAt,
    },
    {
      canonical_id: s.canonicalId,
      source: 'freebench_eval',
      metric_key: 'fb_eval_reasoning',
      score: s.pillarScores.reasoning,
      release_tag: `${s.suiteVersion}:${s.seedTag}`,
      raw_model_name: s.providerModelId,
      measured_at: s.evaluatedAt,
    },
  ]);

  const { error: scoreErr } = await supabase
    .from('benchmark_scores')
    .upsert(scoreRows, { onConflict: 'canonical_id,source,metric_key' });
  if (scoreErr) throw new Error(`benchmark_scores upsert failed: ${scoreErr.message}`);

  const canonicalIds = summaries.map((s) => s.canonicalId);
  const [{ data: existingModels, error: existingErr }, { data: externalScores, error: extErr }] =
    await Promise.all([
      supabase
        .from('models')
        .select('canonical_id, context_window, supports_tools, agentic_coding_score')
        .in('canonical_id', canonicalIds),
      supabase
        .from('benchmark_scores')
        .select('canonical_id, metric_key, score')
        .in('canonical_id', canonicalIds)
        .neq('source', 'freebench_eval'),
    ]);
  if (existingErr) throw new Error(`models lookup failed: ${existingErr.message}`);
  if (extErr) throw new Error(`benchmark_scores lookup failed: ${extErr.message}`);
  const existingById = new Map(
    (existingModels ?? []).map((row) => [row.canonical_id as string, row])
  );
  const externalById = new Map<string, Record<string, number>>();
  for (const row of externalScores ?? []) {
    const cid = row.canonical_id as string;
    const key = row.metric_key as string;
    const val = Number(row.score);
    if (!Number.isFinite(val)) continue;
    const map = externalById.get(cid) ?? {};
    map[key] = val;
    externalById.set(cid, map);
  }

  for (const s of summaries) {
    const existing = existingById.get(s.canonicalId);
    const ext = externalById.get(s.canonicalId) ?? {};
    const hasExternalCore =
      ext.swebench_verified != null ||
      ext.aider_polyglot != null ||
      ext.livebench_coding != null ||
      ext.bfcl_overall != null;
    const fallbackAgenticScore =
      existing && (existing.agentic_coding_score === null || !hasExternalCore)
        ? computeAgenticCodingScore({
            swebenchVerified: ext.swebench_verified ?? null,
            aiderPolyglot: ext.aider_polyglot ?? null,
            livebenchCoding: ext.livebench_coding ?? null,
            bfclOverall: ext.bfcl_overall ?? null,
            livebenchReasoning: ext.livebench_reasoning ?? null,
            contextWindow: (existing.context_window as number | null) ?? null,
            supportsTools: (existing.supports_tools as boolean | null) ?? null,
            fbEvalCoding: s.pillarScores.coding,
            fbEvalTools: s.pillarScores.tools,
            fbEvalReasoning: s.pillarScores.reasoning,
          })
        : null;

    const { error: updErr } = await supabase
      .from('models')
      .update({
        fb_eval_score: s.overallScore,
        fb_eval_coding: s.pillarScores.coding,
        fb_eval_tools: s.pillarScores.tools,
        fb_eval_if: s.pillarScores.if,
        fb_eval_reasoning: s.pillarScores.reasoning,
        fb_eval_version: `${s.suiteVersion}:${s.seedTag}`,
        fb_eval_measured_at: s.evaluatedAt,
        ...(fallbackAgenticScore !== null ? { agentic_coding_score: fallbackAgenticScore } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('canonical_id', s.canonicalId);
    if (updErr) throw new Error(`models update failed (${s.canonicalId}): ${updErr.message}`);
  }

  if (options.revalidate !== false) {
    await revalidateLeaderboard(summaries.map((s) => s.canonicalId));
  }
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

  const activeProviders = PREFERRED_EVAL_PROVIDERS.filter((slug) => hasEvalCredentials(slug));
  out(`Active eval providers: ${activeProviders.join(', ') || 'none'}`);

  const models = await fetchLiveModels();
  const candidates: LeaderboardModel[] = [];
  const maxTargets = flags.modelFilter
    ? 1
    : flags.limit ?? (flags.sweep ? 25 : flags.calibrate ? 8 : 3);

  if (flags.modelFilter) {
    const found = models.find((m) => m.canonical_id === flags.modelFilter);
    if (!found) {
      throw new Error(`Model '${flags.modelFilter}' not found in live catalog`);
    }
    if (rankEligibleOfferings(found.providers, flags.providerFilter).length === 0) {
      throw new Error(`No eligible Direct API credentials for '${flags.modelFilter}'`);
    }
    candidates.push(found);
  } else if (flags.calibrate) {
    for (const anchor of selectStratifiedAnchors(models, maxTargets, flags.providerFilter)) {
      candidates.push(anchor.model);
    }
  } else if (flags.frontier) {
    candidates.push(...prioritizeFrontierModels(models, flags.providerFilter));
  } else if (flags.sweep) {
    candidates.push(...prioritizeSweepModels(models, flags.providerFilter));
  } else {
    candidates.push(...prioritizeUnscoredModels(models));
  }

  if (candidates.length === 0) {
    out('No eligible models matched the criteria/credentials.');
    return;
  }

  out(
    `\nRunning FB-Eval ${FB_EVAL_SUITE_VERSION} (seed=${flags.seedTag}, prompts=${suite.length}, target=${maxTargets})...\n`
  );

  const summaries: ModelEvalSummary[] = [];
  const abortedSummaries: ModelEvalSummary[] = [];
  const anchorPairs: Array<{
    canonicalId: string;
    freebenchScore: number;
    evalSummary: ModelEvalSummary;
  }> = [];
  const startedAt = Date.now();
  const maxDurationMs = flags.maxMinutes * 60_000;
  const cooledDownProviders = new Set<ProviderSlug>();
  let attempts = 0;
  const maxAttempts = flags.sweep ? Math.max(maxTargets * 3, 40) : Math.max(maxTargets * 5, 16);

  for (const model of candidates) {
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

    for (const offering of offerings) {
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
        out(`   ABORTED (${summary.abortReason ?? 'provider error'})`);
        if (flags.write && summary.promptResults.length > 0) {
          await persistEvalRunRows([summary]);
          abortedSummaries.push(summary);
          out(`   Recorded aborted attempt (${summary.promptResults.length}/${summary.totalCount} attempted) in eval_runs.`);
        }
        if (isRateLimitAbort(summary.abortReason)) {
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
        await persistEvalSummaries([summary], { revalidate: false });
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
}

main().then(() => shutdownLangfuseTracing()).catch((error) => {
  const msg = error instanceof Error ? error.stack || error.message : String(error);
  process.stderr.write(`FB-Eval failed: ${msg}\n`);
  process.exitCode = 1;
  void shutdownLangfuseTracing();
});
