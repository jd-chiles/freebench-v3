#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { filterApiModels, selectBestRoute } from '../lib/api/router';
import { parseEnvFile } from '../lib/keys/manager';
import { createFreeBenchProxyServer } from '../lib/proxy/server';
import { detectConfiguredProviders } from '../lib/proxy/upstream';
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

function printProxyHelp(): void {
  process.stdout.write(`Usage: freebench proxy [options]

Start a local OpenAI-compatible HTTP failover proxy powered by live FreeBench rankings.

Options:
  --port=<n>             Port to bind (default: 4141)
  --host=<addr>          Host to bind (default: 127.0.0.1)
  --task=<task>          Default task for freebench/auto (default: agentic-coding)
  --always-free          Restrict routes to recurring always-free tiers only
  --zero-training        Restrict routes to zero-training providers only
  --tools                Require tool/function-calling support
  --min-context=<n>      Minimum context window (e.g. 128000)
  --provider=<a,b>       Comma-separated provider slugs to allow
  --report-429           Opt-in: anonymously report upstream HTTP 429s to FreeBench
  --offline              Use bundled seed snapshot instead of fetching freebench.org
  --help                 Show this help message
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
  let alwaysFreeOnly = false;
  let zeroTrainingOnly = false;
  let toolsOnly = false;
  let minContext = 0;
  let offline = false;
  let report429 = process.env.FREEBENCH_REPORT_429 === '1';
  let providerFilter: ProviderSlug[] | null = null;

  for (const arg of args) {
    if (arg === 'proxy') continue;
    if (arg === '--always-free') alwaysFreeOnly = true;
    else if (arg === '--zero-training') zeroTrainingOnly = true;
    else if (arg === '--tools') toolsOnly = true;
    else if (arg === '--offline') offline = true;
    else if (arg === '--report-429') report429 = true;
    else if (arg.startsWith('--port=')) {
      const n = Number(arg.slice('--port='.length));
      if (Number.isFinite(n) && n > 0 && n < 65536) port = Math.floor(n);
    } else if (arg.startsWith('--host=')) {
      host = arg.slice('--host='.length).trim() || host;
    } else if (arg.startsWith('--task=')) {
      defaultTask = arg.slice('--task='.length).trim() || defaultTask;
    } else if (arg.startsWith('--min-context=')) {
      const n = Number(arg.slice('--min-context='.length));
      if (Number.isFinite(n) && n >= 0) minContext = Math.floor(n);
    } else if (arg.startsWith('--provider=')) {
      providerFilter = arg
        .slice('--provider='.length)
        .split(',')
        .map((s) => s.trim() as ProviderSlug)
        .filter(Boolean);
    }
  }

  const detected = detectConfiguredProviders(process.env);
  const configuredProviders = providerFilter
    ? detected.filter((slug) => providerFilter.includes(slug))
    : detected;

  const { models, source } = await loadModels(offline);

  const proxy = createFreeBenchProxyServer({
    models,
    catalogSource: source,
    configuredProviders,
    defaultTask,
    alwaysFreeOnly,
    zeroTrainingOnly,
    toolsOnly,
    minContext,
    host,
    port,
    report429,
    onLog: (line) => process.stdout.write(`${line}\n`),
    refreshCatalog: offline ? undefined : fetchRemoteModels,
  });

  const info = await proxy.start();
  const routes = proxy.getRoutes('freebench/auto');

  process.stdout.write(`\nFreeBench Auto-Router is running locally!\n`);
  process.stdout.write(`  Live Dashboard: http://${info.host}:${info.port}/ui\n`);
  process.stdout.write(`  Local Address:  ${info.baseUrl}\n`);
  process.stdout.write(`  Ready Sources:  ${configuredProviders.join(', ') || 'none'}\n`);
  process.stdout.write(`  Default Mode:   ${defaultTask} (model: freebench/auto)\n`);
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

  let command: 'best' | 'route' = 'route';
  let task = 'agentic-coding';
  let jsonOutput = false;
  let offline = false;
  const search = new URLSearchParams();

  for (const arg of args) {
    if (arg === 'best' || arg === 'route') {
      command = arg;
    } else if (arg === '--json') {
      jsonOutput = true;
    } else if (arg === '--offline') {
      offline = true;
    } else if (arg === '--always-free') {
      search.set('always_free', '1');
    } else if (arg === '--direct-api') {
      search.set('direct_api', '1');
    } else if (arg === '--zero-training') {
      search.set('zero_training', '1');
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
    const route = selectBestRoute(models, search);
    if (jsonOutput) {
      process.stdout.write(`${JSON.stringify({ source, ...route }, null, 2)}\n`);
      return;
    }

    if (!route.recommended) {
      process.stdout.write(`No free model matched task="${task}".\n`);
      process.exitCode = 1;
      return;
    }

    const r = route.recommended;
    process.stdout.write(
      `Recommended (${task}, via ${source}):\n  ${r.display_name} -> ${r.provider_slug}:${r.provider_model_id}\n  Base URL: ${r.base_url}\n  Env Var:  ${r.env_var}\n  Limits:   ${r.rpm_limit} | ${r.rpd_limit} | ${r.session_viability}\n`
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
