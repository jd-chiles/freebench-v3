import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { CopyButton } from '@/components/CopyButton';
import { ProxySetupTabs } from '@/components/proxy/ProxySetupTabs';
import { getLeaderboardData } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import { VIRTUAL_MODEL_TASKS } from '@/lib/proxy/cooldown';

export const revalidate = 21600;

export const metadata: Metadata = pageMetadata(
  '/proxy',
  'Free AI API Failover Proxy',
  'Run a local router for tools like Cursor, Claude Code, Cline, and Aider. Switch between configured free AI providers when an endpoint returns a rate limit.',
);

const ALIAS_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'freebench/auto': 'Gen 2 adaptive prompt routing (classifies task, complexity & tools)',
  'freebench/fast': 'Staggered dual-provider hedged race for lowest tail latency',
  'freebench/verified': '2-stage cross-family drafter -> frontier verifier (non-streaming)',
  'freebench/quota-saver': 'Prioritizes fast, high-RPD endpoints to preserve frontier quotas',
  'freebench/agentic-coding': 'Best free coding + tool-calling model right now',
  'freebench/coding': 'Top free coding model on LiveBench Coding',
  'freebench/reasoning': 'Top free reasoning model on LiveBench Reasoning',
  'freebench/math': 'Top free math model on LiveBench Math',
  'freebench/tools': 'Best free function-calling model (BFCL)',
  'freebench/vision': 'Top free image/vision model',
  'freebench/long-context': 'Top free model with 128K+ token context',
};

const CLI_FLAGS: ReadonlyArray<{ flag: string; desc: string }> = [
  { flag: '--port=4141', desc: 'Local port to listen on (default: 4141)' },
  { flag: '--host=127.0.0.1', desc: 'Localhost-only address (default: 127.0.0.1)' },
  { flag: '--task=agentic-coding', desc: 'Default task when model is freebench/auto' },
  {
    flag: '--strategy=adaptive',
    desc: 'Gen 2 cascade: adaptive, hedged-fast, verify-cascade, speed-quota-saver, frontier-escalation',
  },
  {
    flag: '--min-uptime=15',
    desc: 'Minimum 7d canary uptime % before quarantining dead models (default: 15)',
  },
  { flag: '--always-free', desc: 'Use recurring-free tiers only (the default)' },
  { flag: '--include-trial-credit', desc: 'Opt in to trial credits that may become billable' },
  { flag: '--zero-training', desc: 'Only use providers that do not train on prompts' },
  { flag: '--tools', desc: 'Require tool / function-calling support' },
  { flag: '--min-context=128000', desc: 'Minimum context window in tokens' },
  { flag: '--provider=groq,google', desc: 'Limit routing to specific provider slugs' },
  { flag: '--report-429', desc: 'Opt-in: anonymously share 429 rate-limit alerts' },
  { flag: '--report-health', desc: 'Opt-in: anonymously share endpoint ok/fail & TTFT telemetry' },
  { flag: '--no-state', desc: 'Disable persisting reliability state to ~/.freebench/' },
  { flag: '--offline', desc: 'Use bundled model snapshot without internet lookup' },
];

const QUICK_FAQS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: 'Can I try the router without paying for an API key?',
    a: 'No. Kilo Gateway (:free) offers recurring anonymous access. OVHcloud AI Endpoints offer anonymous access within time-limited Public Cloud trial credits. Pollinations free models require a Pollinations API key and positive eligible balance. Other providers require their own credentials and tier limits.',
  },
  {
    q: 'Does FreeBench see my code, prompts, or API keys?',
    a: 'The proxy runs on your computer and sends requests directly to the selected upstream provider. Provider retention and training terms vary. Optional FreeBench telemetry is sent only when you enable a reporting flag.',
  },
  {
    q: 'What is a "429 rate limit" error?',
    a: 'Free AI providers limit requests per minute or day. If another configured, eligible provider is available and the first request fails before output begins, FreeBench can try it. A response that has already started streaming cannot resume on a different model.',
  },
  {
    q: 'Do I have to keep the terminal window open?',
    a: 'Yes, while you are coding. Think of it like running a local dev server: leave it open in a terminal tab, or press Ctrl+C anytime to stop.',
  },
];

export default async function LocalProxyPage() {
  const { models } = await getLeaderboardData();
  const providersConfig = getProvidersConfig();
  const directApiCount = Object.values(providersConfig).filter(
    (p) => p.access_mode !== 'harness_only'
  ).length;

  const previewCommand = 'npx freebench route agentic-coding --always-free --offline';
  const simpleLaunchCommand = 'npx freebench proxy';
  const presetLaunchCommand =
    'npx freebench proxy --task=agentic-coding --always-free --zero-training';

  const starterProviders = (['groq', 'google', 'openrouter'] as const).map((slug) => ({
    slug,
    ...providersConfig[slug],
  }));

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
      <section className="space-y-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
          <Shuffle className="h-3.5 w-3.5" />
          <span>FreeBench Auto-Router · Runs on your device</span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Route Free AI Models Across Providers
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
            Free AI providers cut you off fast when you code with Cursor, Claude Code, or Cline.
            FreeBench Auto-Router runs on your own computer and gives your editor one steady local
            address. It routes across {directApiCount} direct APIs and {models.length} listed models
            when your chosen providers are eligible and available. Some providers require their own
            API key or credit balance.
          </p>
        </div>

        <section className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-zinc-100">Preview a coding route before adding keys</h2>
            <CopyButton text={previewCommand} label="Copy preview" />
          </div>
          <pre className="overflow-x-auto text-sm text-emerald-300"><code>{previewCommand}</code></pre>
          <p className="text-sm text-zinc-300">
            See the recommended model, key name and fallbacks from the bundled catalog. No inference runs.
            The first npx launch may download the CLI. For monthly credits,{' '}
            <Link className="text-emerald-300 underline" href="/guides/vercel-ai-gateway">check Vercel’s eligible models</Link>.
          </p>
        </section>

        {/* Visual 3-Step Flow Diagram */}
        <div className="grid gap-3 pt-1 md:grid-cols-3">
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/75 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-zinc-200">
              <Terminal className="h-4 w-4 text-emerald-400" />
              <span>1. Your Coding App</span>
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              Cursor, Claude Code, Cline, or Aider sends prompts to{' '}
              <code className="text-zinc-200">127.0.0.1:4141</code> instead of one single provider.
            </p>
          </div>

          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-emerald-300">
              <Shuffle className="h-4 w-4" />
              <span>2. FreeBench Auto-Router</span>
            </div>
            <p className="mt-1.5 text-xs text-zinc-300">
              Picks the highest-ranked free model that is healthy right now using live FreeBench
              scores.
            </p>
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950/75 p-4">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-amber-300">
              <Activity className="h-4 w-4" />
              <span>3. Pre-Response Failover</span>
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              When an upstream fails before response output begins, FreeBench can cool it down and
              try another eligible provider. It cannot resume a response on a different model after
              streaming has started.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-4">
          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>
                <strong>Local proxy:</strong> Requests go from your computer to the selected provider.
                Provider retention and training terms vary. Optional reporting flags share limited
                telemetry with FreeBench only when enabled.
            </span>
          </div>
          <Link
            href="/stack"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500"
          >
            <Layers className="h-3.5 w-3.5 text-emerald-400" />
            <span>Build Custom Stack</span>
          </Link>
        </div>
      </section>

      {/* 2-Step Quickstart */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Start in 30 Seconds (2 Steps)
          </h2>
          <span className="font-mono text-[11px] text-emerald-400">
            Local launch · Provider limits vary
          </span>
        </div>

        <div className="space-y-5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          {/* Step 1 */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-100">
                Step 1: Start the Auto-Router on your computer
              </h3>
              <CopyButton journeyFormat="proxy-launch" text={simpleLaunchCommand} label="Copy command" />
            </div>

            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-sm text-emerald-300">
              <code>{simpleLaunchCommand}</code>
            </pre>

            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div className="space-y-1">
                <p>
                  <strong>Recurring-free routes are the default:</strong> Kilo Gateway (
                  <code className="font-mono text-emerald-100">:free</code> models), OVHcloud AI
                  Endpoints and Pollinations are trial-credit options. OVHcloud supports anonymous
                  access with per-IP limits; Pollinations requires a key and positive eligible balance
                  for its $0 models. Pass <code className="font-mono">--include-trial-credit</code> to
                  allow trial routes.
                </p>
                <p className="text-emerald-200/80">
                  Once running, open{' '}
                  <code className="rounded bg-zinc-950/70 px-1.5 py-0.5 font-mono text-emerald-300">
                    http://127.0.0.1:4141/ui
                  </code>{' '}
                  in your browser to watch live routes, cooldown timers, and estimated money saved.
                </p>
              </div>
            </div>
          </div>

          {/* Step 2 */}
          <div className="space-y-2.5 border-t border-zinc-800 pt-5">
            <h3 className="text-sm font-semibold text-zinc-100">
              Step 2: Connect your coding app
            </h3>
            <p className="text-xs text-zinc-400">
              Pick your tool below and paste the settings. Leave the terminal from Step 1 open in
              the background.
            </p>
            <ProxySetupTabs />
          </div>
        </div>
      </section>

      {/* Optional Step 3: Level Up */}
      <section className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/25 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Optional: Add Provider Keys for More Routing Options
            </h2>
          </div>
          <CopyButton text="GROQ_API_KEY=your_key" label="Copy .env.local example" />
        </div>

        <p className="text-xs leading-relaxed text-zinc-400">
          Some providers require a key, and limits differ by provider and model. Check each provider&apos;s
          current eligibility before adding a key to{' '}
          <code className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-zinc-200">
            .env.local
          </code>
          :
        </p>

        <div className="grid gap-2.5 sm:grid-cols-3">
          {starterProviders.map((provider) => (
            <a
              key={provider.slug}
              href={provider.signup_url}
              data-journey-provider={provider.slug}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5 text-xs transition-colors hover:border-zinc-600"
            >
              <div>
                <div className="font-semibold text-zinc-100">{provider.display_name}</div>
                <div className="mt-0.5 font-mono text-[11px] text-zinc-400">
                  {provider.rpm_limit} · {provider.rpd_limit}
                </div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            </a>
          ))}
        </div>
      </section>

      {/* Plain-English FAQ */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <HelpCircle className="h-3.5 w-3.5" />
          <span>Quick Answers</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {QUICK_FAQS.map((item) => (
            <div
              key={item.q}
              className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
            >
              <h3 className="text-xs font-semibold text-zinc-100">{item.q}</h3>
              <p className="text-xs leading-relaxed text-zinc-400">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Collapsible Power-User Reference */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          For Power Users (Advanced Options &amp; Technical Details)
        </h2>

        {/* Advanced 1: CLI Flags & Presets */}
        <details className="group rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-zinc-200">
            <span>CLI Flags &amp; Custom Presets</span>
            <ChevronDown className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-4 space-y-3 border-t border-zinc-800 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-zinc-400">
                Strict preset (always-free + zero prompt training + coding):
              </span>
              <CopyButton journeyFormat="proxy-preset" text={presetLaunchCommand} label="Copy preset" />
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-emerald-300">
              <code>{presetLaunchCommand}</code>
            </pre>
            <div className="grid gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-3">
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
        </details>

        {/* Advanced 2: Virtual Model Aliases */}
        <details className="group rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-zinc-200">
            <span>Task Model Names (Virtual Aliases)</span>
            <ChevronDown className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950/60">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/80 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  <th className="px-4 py-2.5">Model String</th>
                  <th className="px-4 py-2.5">Routing Behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {Object.keys(VIRTUAL_MODEL_TASKS).map((alias) => (
                  <tr key={alias} className="hover:bg-zinc-900/70">
                    <td className="px-4 py-2 font-mono text-emerald-300">{alias}</td>
                    <td className="px-4 py-2 text-zinc-300">
                      {ALIAS_DESCRIPTIONS[alias] ?? 'Task-routed free failover chain'}
                    </td>
                  </tr>
                ))}
                <tr className="hover:bg-zinc-900/70">
                  <td className="px-4 py-2 font-mono text-cyan-300">
                    freebench/&lt;canonical_id&gt;
                  </td>
                  <td className="px-4 py-2 text-zinc-300">
                    Pins a specific model (e.g. <code>freebench/deepseek-r1</code>) and rotates
                    across every free Direct API provider hosting it
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>

        {/* Advanced 3: Local HTTP Endpoints & Privacy */}
        <details className="group rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-zinc-200">
            <span>Local HTTP Endpoints, Debug Headers &amp; Security Specs</span>
            <ChevronDown className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-4 grid gap-4 border-t border-zinc-800 pt-4 md:grid-cols-2">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                <Activity className="h-3.5 w-3.5 text-cyan-400" />
                <span>Endpoints &amp; Debug Headers</span>
              </div>
              <ul className="space-y-1.5 text-xs text-zinc-300">
                <li>
                  <code className="font-mono text-emerald-300">POST /v1/chat/completions</code> —
                  OpenAI chat completions with SSE streaming &amp; tool calls
                </li>
                <li>
                  <code className="font-mono text-emerald-300">POST /v1/messages</code> — Anthropic
                  Messages adapter for Claude Code
                </li>
                <li>
                  <code className="font-mono text-emerald-300">GET /ui</code> — Live local status
                  dashboard
                </li>
                <li>
                  <code className="font-mono text-emerald-300">GET /v1/models</code> — Virtual
                  aliases + top active canonical IDs
                </li>
                <li>
                  <code className="font-mono text-emerald-300">GET /health</code> — JSON stats,
                  active providers &amp; cooldown timers
                </li>
              </ul>
              <div className="pt-1 font-mono text-[11px] text-zinc-400">
                Gen 2 Headers on 200 OK:{' '}
                <code className="text-zinc-200">X-FreeBench-Router-Version</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Detected-Task</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Complexity</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Cascade-Strategy</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Score</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Pruned-Count</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Provider</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Model</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Canonical-Id</code>,{' '}
                <code className="text-zinc-200">X-FreeBench-Failovers</code>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Local Routing &amp; Provider Privacy</span>
              </div>
              <ul className="space-y-1.5 text-xs text-zinc-300">
                <li>
                  <strong>Provider-bound requests:</strong> Prompts and provider keys go directly
                  from your machine to the selected upstream. Check that provider&apos;s data terms.
                </li>
                <li>
                  <strong>Loopback-only by default:</strong> Binds strictly to{' '}
                  <code className="font-mono">127.0.0.1</code> so your local port isn&apos;t exposed
                  to your LAN.
                </li>
                <li>
                  <strong>Direct APIs only:</strong> Automatically excludes harness-only tiers
                  (OpenCode Zen) and falls back to the bundled snapshot if offline.
                </li>
              </ul>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
