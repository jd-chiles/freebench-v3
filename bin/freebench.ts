#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { filterApiModels, selectBestRoute, selectDynamicRoute } from '../lib/api/router';
import { parseEnvFile } from '../lib/keys/manager';
import { buildGen2CascadePlan, CooldownTracker } from '../lib/proxy/cooldown';
import { createFreeBenchProxyServer } from '../lib/proxy/server';
import { detectConfiguredProviders, getProviderApiKeys } from '../lib/proxy/upstream';
import type { CascadeStrategy } from '../lib/router';
import type { LeaderboardModel, ProviderSlug } from '../lib/supabase/types';
import { APP_VERSION_TAG } from '../lib/version';

function loadOfflineModels(): LeaderboardModel[] {
  const seedUrl = new URL('../data/seed-snapshot.json', import.meta.url);
  const parsed = JSON.parse(readFileSync(seedUrl, 'utf8')) as { models: LeaderboardModel[] };
  return parsed.models;
}

function loadLocalEnvFiles(): void {
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    const parsed = parseEnvFile(readFileSync(filePath, 'utf8'));
    for (const [key, value] of Object.entries(parsed)) {
      if (!process.env[key] && value) {
        process.env[key] = value;
      }
    }
  }
}

async function fetchRemoteModels(): Promise<{ models: LeaderboardModel[]; source: string } | null> {
  const baseUrl = (process.env.FREEBENCH_API_URL?.trim() || 'https://www.freebench.org').replace(
    /\/$/,
    ''
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch(`${baseUrl}/api/v1/models`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as { models?: LeaderboardModel[] };
    if (Array.isArray(payload.models) && payload.models.length > 0) {
      return { models: payload.models, source: baseUrl };
    }
  } catch {
    // Fall back to local snapshot when offline or remote unreachable.
  } finally {
    clearTimeout(timeout);
  }
  return null;
}

async function loadModels(offline: boolean): Promise<{ models: LeaderboardModel[]; source: string }> {
  if (offline) {
    return { models: loadOfflineModels(), source: 'seed-snapshot' };
  }
  const remote = await fetchRemoteModels();
  if (remote) return remote;
  return { models: loadOfflineModels(), source: 'seed-snapshot' };
}

const VALID_STRATEGIES = new Set<CascadeStrategy>([
  'adaptive',
  'speed-quota-saver',
  'diverse-failover',
  'frontier-escalation',
  'hedged-fast',
  'verify-cascade',
]);

function parseStrategy(raw: string): CascadeStrategy | undefined {
  const trimmed = raw.trim() as CascadeStrategy;
  return VALID_STRATEGIES.has(trimmed) ? trimmed : undefined;
}

function printProxyHelp(): void {
  process.stdout.write(`Usage: freebench proxy [options]

Start a local OpenAI-compatible HTTP failover proxy powered by Gen 2 FreeBench routing.

Options:
  --port=<n>             Port to bind (default: 4141)
  --host=<addr>          Host to bind (default: 127.0.0.1)
  --task=<task>          Default task for freebench/auto (default: agentic-coding)
  --strategy=<name>      Gen 2 cascade strategy: adaptive (default), speed-quota-saver,
                         diverse-failover, frontier-escalation, hedged-fast, verify-cascade
  --min-uptime=<pct>     Minimum 7d canary uptime % before quarantining (default: 15)
  --always-free          Use recurring-free tiers only (default)
  --include-trial-credit Allow trial-credit routes that may become billable
  --zero-training        Restrict routes to zero-training providers only
  --tools                Require tool/function-calling support
  --min-context=<n>      Minimum context window (e.g. 128000)
  --provider=<a,b>       Comma-separated provider slugs to allow
  --max-failovers=<n>    Maximum upstream calls per request (default: 6 or provider count, max: 32)
  --report-429           Opt-in: anonymously report upstream HTTP 429s to FreeBench
  --report-health        Opt-in: anonymously share endpoint ok/fail & TTFT telemetry
  --no-state             Disable persisting reliability state to ~/.freebench/
  --dry-run              Preview detected providers, keys & Gen 2 cascade without binding a port
  --offline              Use bundled seed snapshot instead of fetching freebench.org
  --help                 Show this help message
`);
}

function printTopLevelHelp(): void {
  process.stdout.write(`Usage: freebench <command> [options]

Commands:
  route [task]           Recommend the best free model & fallbacks (supports --prompt="..." --strategy=...)
  best [task]            List top ranked free models for a task
  proxy [options]        Start the local Gen 2 Auto-Router HTTP failover proxy

Options:
  --json                 Emit JSON output (route/best)
  --offline              Use bundled seed snapshot
  --version, -v          Show CLI version
  --help, -h             Show this help message
`);
}

async function runProxyCommand(args: string[]): Promise<void> {
  if (args.includes('--help') || args.includes('-h')) {
    printProxyHelp();
    return;
  }

  loadLocalEnvFiles();

  let port = 4141;
  let host = '127.0.0.1';
  let defaultTask = 'agentic-coding';
  let defaultStrategy: CascadeStrategy = 'adaptive';
  let minUptimePct: number | null = null;
  let alwaysFreeOnly = true;
  let zeroTrainingOnly = false;
  let toolsOnly = false;
  let minContext = 0;
  let offline = false;
  let dryRun = false;
  let report429 = process.env.FREEBENCH_REPORT_429 === '1';
  let reportHealth = process.env.FREEBENCH_REPORT_HEALTH === '1';
  let providerFilter: ProviderSlug[] | null = null;
  let maxFailovers: number | undefined;

  for (const arg of args) {
    if (arg === 'proxy') continue;
    if (arg === '--always-free') alwaysFreeOnly = true;
    else if (arg === '--include-trial-credit') alwaysFreeOnly = false;
    else if (arg === '--zero-training') zeroTrainingOnly = true;
    else if (arg === '--tools') toolsOnly = true;
    else if (arg === '--offline') offline = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--no-state') continue;
    else if (arg === '--report-429') report429 = true;
    else if (arg === '--report-health') reportHealth = true;
    else if (arg.startsWith('--port=')) {
      const n = Number(arg.slice('--port='.length));
      if (!Number.isFinite(n) || n <= 0 || n >= 65536) {
        process.stderr.write(`Invalid --port value: ${arg}\n`);
        process.exitCode = 1;
        return;
      }
      port = Math.floor(n);
    } else if (arg.startsWith('--host=')) {
      host = arg.slice('--host='.length).trim() || host;
    } else if (arg.startsWith('--task=')) {
      defaultTask = arg.slice('--task='.length).trim() || defaultTask;
    } else if (arg.startsWith('--strategy=')) {
      const parsed = parseStrategy(arg.slice('--strategy='.length));
      if (!parsed) {
        process.stderr.write(
          `Invalid --strategy value: ${arg}. Valid: ${[...VALID_STRATEGIES].join(', ')}\n`
        );
        process.exitCode = 1;
        return;
      }
      defaultStrategy = parsed;
    } else if (arg.startsWith('--min-uptime=')) {
      const n = Number(arg.slice('--min-uptime='.length));
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        process.stderr.write(`Invalid --min-uptime value (0-100): ${arg}\n`);
        process.exitCode = 1;
        return;
      }
      minUptimePct = n;
    } else if (arg.startsWith('--min-context=')) {
      const n = Number(arg.slice('--min-context='.length));
      if (!Number.isFinite(n) || n < 0) {
        process.stderr.write(`Invalid --min-context value: ${arg}\n`);
        process.exitCode = 1;
        return;
      }
      minContext = Math.floor(n);
    } else if (arg.startsWith('--max-failovers=')) {
      const n = Number(arg.slice('--max-failovers='.length));
      if (!Number.isInteger(n) || n < 1 || n > 32) {
        process.stderr.write(`Invalid --max-failovers value (1-32): ${arg}\n`);
        process.exitCode = 1;
        return;
      }
      maxFailovers = n;
    } else if (arg.startsWith('--provider=')) {
      providerFilter = arg
        .slice('--provider='.length)
        .split(',')
        .map((s) => s.trim() as ProviderSlug)
        .filter(Boolean);
    } else if (arg.startsWith('--')) {
      process.stderr.write(`Unknown option: ${arg}. Run 'freebench proxy --help' for usage.\n`);
      process.exitCode = 1;
      return;
    }
  }

  const detected = detectConfiguredProviders(process.env);
  const configuredProviders = providerFilter
    ? detected.filter((slug) => providerFilter.includes(slug))
    : detected;
  const defaultAttemptBudget = Math.min(32, Math.max(6, configuredProviders.length));

  const { models, source } = await loadModels(offline);

  if (dryRun) {
    const tracker = new CooldownTracker(
      Date.now,
      minUptimePct !== null ? { minUptime7dPct: minUptimePct } : {}
    );
    const plan = buildGen2CascadePlan(
      models,
      {
        requestedModel: 'freebench/auto',
        defaultTask,
        strategy: defaultStrategy,
        configuredProviders,
        alwaysFreeOnly,
        zeroTrainingOnly,
        toolsOnly,
        minContext,
        maxCandidates: 40,
      },
      tracker
    );
    const keyCounts = configuredProviders.map(
      (p) => `${p}(${Math.max(1, getProviderApiKeys(p, process.env).length)}k)`
    );
    process.stdout.write(`FreeBench Proxy Dry-Run (catalog: ${source})\n`);
    process.stdout.write(`  Configured Providers: ${keyCounts.join(', ') || 'none'}\n`);
    process.stdout.write(`  Strategy: ${plan.strategy} | Attempt Budget: ${maxFailovers ?? defaultAttemptBudget} | Pruned Dead: ${plan.prunedCount}\n`);
    for (const [idx, c] of plan.candidates.entries()) {
      process.stdout.write(
        `  ${idx + 1}. [${c.role}] ${c.displayName} -> ${c.offering.provider_slug}:${c.offering.provider_model_id} (score=${c.scores.total})\n`
      );
    }
    return;
  }

  const proxy = createFreeBenchProxyServer({
    models,
    catalogSource: source,
    configuredProviders,
    defaultTask,
    defaultStrategy,
    reliabilityPolicy: minUptimePct !== null ? { minUptime7dPct: minUptimePct } : undefined,
    reliabilityStatePath: args.includes('--no-state')
      ? null
      : path.join(os.homedir(), '.freebench', 'reliability-state.json'),
    alwaysFreeOnly,
    zeroTrainingOnly,
    toolsOnly,
    minContext,
    maxFailovers,
    host,
    port,
    report429,
    reportHealth,
    onLog: (line) => process.stdout.write(`${line}\n`),
    refreshCatalog: offline ? undefined : fetchRemoteModels,
  });

  const info = await proxy.start();
  const routes = proxy.getRoutes('freebench/auto');

  process.stdout.write(`\nFreeBench Gen 2 Auto-Router is running locally!\n`);
  process.stdout.write(`  Live Dashboard: http://${info.host}:${info.port}/ui\n`);
  process.stdout.write(`  Local Address:  ${info.baseUrl}\n`);
  process.stdout.write(`  Ready Sources:  ${configuredProviders.join(', ') || 'none'}\n`);
  process.stdout.write(
    `  Gen 2 Strategy: ${defaultStrategy} (aliases: freebench/auto, freebench/fast, freebench/verified, freebench/quota-saver)\n`
  );
  process.stdout.write(
    `  Quarantine:     min ${minUptimePct ?? 15}% 7d uptime (default task: ${defaultTask})\n`
  );
  if (report429) {
    process.stdout.write('  Telemetry:      --report-429 enabled (anonymous 429 alerts)\n');
  }
  if (routes.length > 0) {
    process.stdout.write('\nBackup model order:\n');
    for (const [idx, r] of routes.slice(0, 5).entries()) {
      process.stdout.write(
        `  ${idx + 1}. ${r.displayName} -> ${r.offering.provider_slug}:${r.offering.provider_model_id}\n`
      );
    }
  } else {
    process.stdout.write(
      '\nWarning: No matching routes found. Add provider API keys to .env.local or relax filters.\n'
    );
  }
  process.stdout.write(
    `\nPoint Cursor / Cline / OpenAI SDK to:\n  baseURL: "${info.baseUrl}"\n  apiKey:  "freebench-local"\n  model:   "freebench/auto"\n\nOr point Claude Code (Anthropic /v1/messages) to:\n  ANTHROPIC_BASE_URL="http://${info.host}:${info.port}"\n  ANTHROPIC_API_KEY="freebench-local"\n\nPress Ctrl+C to stop.\n`
  );

  const shutdown = () => {
    void proxy.stop().finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--version') || args.includes('-v')) {
    process.stdout.write(`freebench ${APP_VERSION_TAG}\n`);
    return;
  }
  if (args[0] === 'proxy') {
    await runProxyCommand(args);
    return;
  }
  if (args.includes('--help') || args.includes('-h')) {
    printTopLevelHelp();
    return;
  }

  let command: 'best' | 'route' = 'route';
  let task = 'agentic-coding';
  let promptText: string | null = null;
  let strategy: CascadeStrategy | undefined;
  let jsonOutput = false;
  let offline = false;
  const search = new URLSearchParams();
  search.set('always_free', '1');

  for (const arg of args) {
    if (arg === 'best' || arg === 'route') {
      command = arg;
    } else if (arg === '--json') {
      jsonOutput = true;
    } else if (arg === '--offline') {
      offline = true;
    } else if (arg === '--always-free') {
      search.set('always_free', '1');
    } else if (arg === '--include-trial-credit') {
      search.delete('always_free');
      search.set('include_trial_credit', '1');
    } else if (arg === '--direct-api') {
      search.set('direct_api', '1');
    } else if (arg === '--zero-training') {
      search.set('zero_training', '1');
    } else if (arg.startsWith('--prompt=')) {
      promptText = arg.slice('--prompt='.length);
    } else if (arg.startsWith('--strategy=')) {
      strategy = parseStrategy(arg.slice('--strategy='.length));
      if (strategy) search.set('strategy', strategy);
    } else if (arg.startsWith('--provider=')) {
      search.set('provider', arg.slice('--provider='.length));
    } else if (arg.startsWith('--min-context=')) {
      search.set('min_context', arg.slice('--min-context='.length));
    } else if (arg.startsWith('--limit=')) {
      search.set('limit', arg.slice('--limit='.length));
    } else if (!arg.startsWith('--')) {
      task = arg;
    }
  }

  search.set('task', task);
  const { models, source } = await loadModels(offline);

  if (command === 'route') {
    const providerList = search.get('provider')
      ? (search
          .get('provider')!
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean) as ProviderSlug[])
      : undefined;
    const minCtxNum = Number(search.get('min_context') ?? '0');

    const route = promptText
      ? selectDynamicRoute(models, {
          messages: [{ role: 'user', content: promptText }],
          strategy,
          providers: providerList,
          always_free: search.has('always_free') ? search.get('always_free') === '1' : undefined,
          include_trial_credit: search.get('include_trial_credit') === '1',
          zero_training: search.get('zero_training') === '1',
          min_context: Number.isFinite(minCtxNum) && minCtxNum > 0 ? minCtxNum : undefined,
        })
      : selectBestRoute(models, search);
    if (jsonOutput) {
      process.stdout.write(`${JSON.stringify({ source, ...route }, null, 2)}\n`);
      return;
    }

    if (!route.recommended) {
      process.stdout.write(`No free model matched task="${route.task}". Check provider and context filters.\n`);
      process.exitCode = 1;
      return;
    }

    const r = route.recommended;
    process.stdout.write(
      `Recommended (${route.task}, via ${source}):\n  Strategy: ${route.strategy} | Fallbacks: ${route.fallbacks.length}\n  ${r.display_name} -> ${r.provider_slug}:${r.provider_model_id}\n  Base URL: ${r.base_url}\n  Env Var:  ${r.env_var}\n  Limits:   ${r.rpm_limit} | ${r.rpd_limit} | ${r.session_viability}\n`
    );
    if (route.fallbacks.length > 0) {
      process.stdout.write('\nFallbacks:\n');
      for (const fb of route.fallbacks) {
        process.stdout.write(
          `  - ${fb.display_name} -> ${fb.provider_slug}:${fb.provider_model_id} (${fb.rpm_limit})\n`
        );
      }
    }
    return;
  }

  if (!search.has('limit')) search.set('limit', '10');
  const ranked = filterApiModels(models, search);
  if (jsonOutput) {
    process.stdout.write(`${JSON.stringify({ source, task, count: ranked.length, models: ranked }, null, 2)}\n`);
    return;
  }

  process.stdout.write(`Top Free Models for ${task} (${source}):\n`);
  for (const [idx, m] of ranked.entries()) {
    const p = m.providers[0];
    process.stdout.write(
      `  ${idx + 1}. ${m.display_name} | score=${m.freebench_score ?? '-'} | ${p?.provider_slug}:${p?.provider_model_id}\n`
    );
  }
}

main().catch((err) => {
  process.stderr.write(`freebench CLI error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
