import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Terminal,
} from 'lucide-react';
import { CopyButton } from '@/components/CopyButton';
import { ProxySetupTabs } from '@/components/proxy/ProxySetupTabs';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { VIRTUAL_MODEL_TASKS } from '@/lib/proxy/cooldown';

export const revalidate = 21600;

export const metadata: Metadata = {
  title: 'FreeBench Local Failover Proxy — Zero-Config 429 Rotation',
  description:
    'Run a 100% local OpenAI-compatible HTTP proxy on 127.0.0.1:4141 that routes Cursor, Cline, Aider, and OpenCode across your free Direct API keys with automatic 429 cooldown failover.',
};

const ALIAS_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'freebench/auto': 'Uses your proxy --task default (defaults to agentic-coding)',
  'freebench/agentic-coding': 'Top tool-calling + coding model ranked by Agentic Coding score',
  'freebench/coding': 'Highest-ranked coding model on LiveBench Coding',
  'freebench/reasoning': 'Top reasoning model on LiveBench Reasoning',
  'freebench/math': 'Top math model on LiveBench Math',
  'freebench/tools': 'Highest BFCL tool-calling model with function calling enabled',
  'freebench/vision': 'Top multimodal vision-capable free model',
  'freebench/long-context': 'Top model supporting 128K+ token context windows',
};

const CLI_FLAGS: ReadonlyArray<{ flag: string; desc: string }> = [
  { flag: '--port=4141', desc: 'Local port to bind (default: 4141)' },
  { flag: '--host=127.0.0.1', desc: 'Loopback host address (default: 127.0.0.1)' },
  { flag: '--task=agentic-coding', desc: 'Default task when model is freebench/auto' },
  { flag: '--always-free', desc: 'Exclude one-time trial credit tiers' },
  { flag: '--zero-training', desc: 'Only route to providers with zero prompt training' },
  { flag: '--tools', desc: 'Require tool / function-calling support' },
  { flag: '--min-context=128000', desc: 'Minimum context window in tokens' },
  { flag: '--provider=groq,google', desc: 'Restrict routing to specific Direct API slugs' },
  { flag: '--report-429', desc: 'Opt-in: anonymously report upstream 429s to FreeBench' },
  { flag: '--offline', desc: 'Use bundled snapshot instead of fetching freebench.org' },
];

export default async function LocalProxyPage() {
  const { models } = await getLeaderboardData();
  const providersConfig = getProvidersConfig();
  const directApiCount = Object.values(providersConfig).filter(
    (p) => p.access_mode !== 'harness_only'
  ).length;

  const launchCommand =
    'npm run proxy -- --task=agentic-coding --always-free --zero-training';

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Leaderboard</span>
        </Link>
        <Link
          href="/stack"
          className="inline-flex items-center gap-1 font-mono text-xs text-emerald-400 hover:underline"
        >
          <span>Customize in Stack Builder</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Hero */}
      <section className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
          <Shuffle className="h-3.5 w-3.5" />
          <span>Zero-Config Local 429 Failover Proxy</span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
          Never Lose a Coding Session to HTTP 429 Again
        </h1>

        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          Any single free-tier LLM provider hits rate limits fast during agentic coding loops.
          FreeBench Local Proxy runs on your own machine at{' '}
          <code className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-xs text-emerald-300">
            http://127.0.0.1:4141/v1
          </code>
          , pools all {directApiCount} Direct API providers ({models.length} live models), routes
          using real FreeBench scores and canary health, and automatically fails over on{' '}
          <code className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-xs text-zinc-200">
            429
          </code>{' '}
          or timeouts.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/stack"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Generate Your Proxy Command</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500"
          >
            <span>Explore Live Rankings</span>
          </Link>
        </div>
      </section>

      {/* How It Works (3 steps) */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          How It Works Under the Hood
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-emerald-400">
              <Terminal className="h-4 w-4" />
              <span>1. Point Your Agent Once</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              Configure Cursor, Cline, Aider, OpenCode, or the OpenAI SDK to send requests to{' '}
              <code className="text-zinc-100">http://127.0.0.1:4141/v1</code> with virtual model{' '}
              <code className="text-emerald-300">freebench/auto</code>.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-cyan-400">
              <Activity className="h-4 w-4" />
              <span>2. Live Benchmark & Health Routing</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              On startup (and every 15 minutes), the proxy auto-detects keys in your environment,
              pulls live FreeBench rankings + canary TTFT/uptime, excludes harness-only tiers, and
              picks the highest-ranked healthy endpoint.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-amber-400">
              <RefreshCw className="h-4 w-4" />
              <span>3. Automatic 429 Cooldown Failover</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              If Provider #1 returns HTTP <code className="text-zinc-100">429</code>,{' '}
              <code className="text-zinc-100">503</code>, or times out, the proxy parses{' '}
              <code className="text-zinc-100">Retry-After</code>, parks that endpoint in cooldown,
              and transparently retries on Provider #2—with full SSE streaming passthrough.
            </p>
          </div>
        </div>
      </section>

      {/* 3-Step Quickstart */}
      <section className="space-y-4">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          3-Step Quickstart
        </h2>

        <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-100">
                Step 1: Add 2+ Free Direct API Keys to <code className="font-mono">.env.local</code>
              </h3>
              <CopyButton text="npm run keys:wizard" label="Copy wizard" />
            </div>
            <p className="text-xs text-zinc-400">
              Pollinations and Kilo Gateway (<code className="font-mono">:free</code> models) work
              anonymously out of the box, and adding free keys for Groq, Google AI Studio,
              OpenRouter, Cerebras, or NVIDIA NIM gives you deep 429 failover. Run{' '}
              <code className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-zinc-200">
                npm run keys:wizard
              </code>{' '}
              or copy <code className="font-mono">.env.example</code> from{' '}
              <Link href="/stack" className="text-emerald-400 hover:underline">
                Stack Builder
              </Link>
              .
            </p>
          </div>

          <div className="space-y-2 border-t border-zinc-800 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-100">
                Step 2: Launch the Local Proxy
              </h3>
              <CopyButton text={launchCommand} label="Copy command" />
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-emerald-300">
              <code>{launchCommand}</code>
            </pre>

            <div className="grid gap-2 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              {CLI_FLAGS.map((item) => (
                <div
                  key={item.flag}
                  className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2"
                >
                  <code className="font-mono text-[11px] font-semibold text-zinc-100">
                    {item.flag}
                  </code>
                  <p className="mt-0.5 text-[11px] text-zinc-400">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-zinc-800 pt-4">
            <h3 className="text-sm font-semibold text-zinc-100">
              Step 3: Connect Your Coding Agent or SDK
            </h3>
            <ProxySetupTabs />
          </div>
        </div>
      </section>

      {/* Virtual Model Aliases */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Virtual Model Aliases
        </h2>
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/70 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                <th className="px-4 py-3">Model String</th>
                <th className="px-4 py-3">Routing Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {Object.keys(VIRTUAL_MODEL_TASKS).map((alias) => (
                <tr key={alias} className="hover:bg-zinc-900/70">
                  <td className="px-4 py-2.5 font-mono text-emerald-300">{alias}</td>
                  <td className="px-4 py-2.5 text-zinc-300">
                    {ALIAS_DESCRIPTIONS[alias] ?? 'Task-routed free failover chain'}
                  </td>
                </tr>
              ))}
              <tr className="hover:bg-zinc-900/70">
                <td className="px-4 py-2.5 font-mono text-cyan-300">
                  freebench/&lt;canonical_id&gt;
                </td>
                <td className="px-4 py-2.5 text-zinc-300">
                  Pins a specific model (e.g. <code>freebench/deepseek-r1</code>) and rotates across
                  every free Direct API provider hosting it
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Endpoints, Headers & Privacy Guarantees */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <Activity className="h-4 w-4 text-cyan-400" />
            <span>Endpoints & Debug Headers</span>
          </div>
          <ul className="space-y-2 text-xs text-zinc-300">
            <li>
              <code className="font-mono text-emerald-300">POST /v1/chat/completions</code> — OpenAI
              chat completions with SSE streaming & tool calls
            </li>
            <li>
              <code className="font-mono text-emerald-300">POST /v1/messages</code> — Anthropic
              Messages adapter for Claude Code (streaming + tools)
            </li>
            <li>
              <code className="font-mono text-emerald-300">GET /ui</code> — Live local status
              dashboard (cooldown timers, failover log &amp; savings)
            </li>
            <li>
              <code className="font-mono text-emerald-300">GET /v1/models</code> — Lists all virtual
              aliases + your top active canonical IDs
            </li>
            <li>
              <code className="font-mono text-emerald-300">GET /health</code> — Live active
              providers, cooldown timers, and failover counters
            </li>
          </ul>
          <div className="border-t border-zinc-800 pt-3 font-mono text-[11px] text-zinc-400">
            Response headers on every 200 OK:{' '}
            <code className="text-zinc-200">X-FreeBench-Provider</code>,{' '}
            <code className="text-zinc-200">X-FreeBench-Model</code>,{' '}
            <code className="text-zinc-200">X-FreeBench-Canonical-Id</code>,{' '}
            <code className="text-zinc-200">X-FreeBench-Failovers</code>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Security & Privacy Guarantees</span>
          </div>
          <ul className="space-y-2 text-xs text-zinc-300">
            <li className="flex items-start gap-2">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                <strong>Keys stay 100% local:</strong> API keys and prompts go directly from your
                machine to the upstream provider—never through FreeBench servers.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                <strong>Loopback-only by default:</strong> Binds strictly to{' '}
                <code className="font-mono">127.0.0.1</code> so your local port isn&apos;t exposed
                to your LAN.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                <strong>Direct APIs only:</strong> Automatically excludes harness-only tiers
                (OpenCode Zen) and falls back to the bundled snapshot if offline.
              </span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
