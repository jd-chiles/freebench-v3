'use client';

import { recordJourney } from '@/lib/analytics/journey';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  Globe,
  Infinity as InfinityIcon,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CopyButton } from '@/components/CopyButton';
import { ProviderBadge } from '@/components/ProviderBadge';
import { SessionViabilityBadge } from '@/components/SessionViabilityBadge';
import type { RouteSelectionResponse } from '@/lib/api/router';
import type { SortCategory } from '@/lib/leaderboard/url-state';
import {
  computeSessionViability,
  formatCompactNumber,
  resolveEffectiveLimits,
} from '@/lib/providers/limits';
import { KEYLESS_PROVIDERS, loadMyKeys, saveMyKeys } from '@/lib/providers/my-keys';
import { getProvidersConfig } from '@/lib/providers/types';
import {
  DEFAULT_RELIABILITY_POLICY,
  ReliabilityEngine,
  planCascade,
  type CascadeStrategy,
  type DetectedTask,
  type PromptAnalysis,
} from '@/lib/router';
import { buildFallbackStack, type GeneratedStackConfig } from '@/lib/snippets/stack-generator';
import type { LeaderboardModel, ProviderSlug } from '@/lib/supabase/types';

interface StackBuilderClientProps {
  models: LeaderboardModel[];
}

const TASK_OPTIONS: ReadonlyArray<{ id: SortCategory; label: string; detectedTask: DetectedTask }> = [
  { id: 'agentic', label: 'Agentic Coding', detectedTask: 'agentic-coding' },
  { id: 'overall', label: 'General / Overall', detectedTask: 'general-chat' },
  { id: 'coding', label: 'Coding', detectedTask: 'coding' },
  { id: 'reasoning', label: 'Reasoning', detectedTask: 'reasoning' },
  { id: 'math', label: 'Math', detectedTask: 'math' },
  { id: 'tools', label: 'Tool Use (BFCL)', detectedTask: 'tool-calling' },
];

const STRATEGY_OPTIONS: ReadonlyArray<{
  id: CascadeStrategy;
  label: string;
  alias: string;
  desc: string;
}> = [
  {
    id: 'adaptive',
    label: 'Adaptive (Auto)',
    alias: 'freebench/auto',
    desc: 'Classifies every prompt live and picks the optimal cascade strategy automatically.',
  },
  {
    id: 'frontier-escalation',
    label: 'Frontier Escalation',
    alias: 'freebench/agentic-coding',
    desc: 'Frontier primary + cross-family frontier backup + high-viability workhorse safety net.',
  },
  {
    id: 'diverse-failover',
    label: 'Diverse Failover',
    alias: 'freebench/coding',
    desc: 'Strict cross-provider and cross-family interleaving to avoid correlated failures.',
  },
  {
    id: 'speed-quota-saver',
    label: 'Speed & Quota Saver',
    alias: 'freebench/quota-saver',
    desc: 'Routes to fast, high-RPD endpoints to protect scarce frontier free-tier quotas.',
  },
  {
    id: 'hedged-fast',
    label: 'Hedged Fast (2.5s Race)',
    alias: 'freebench/fast',
    desc: 'Starts hop #1 and races hop #2 on a different provider if TTFT exceeds 2.5s.',
  },
  {
    id: 'verify-cascade',
    label: 'Verify Cascade (2-Stage)',
    alias: 'freebench/verified',
    desc: 'Fast cross-family drafter refined by a frontier verifier model (non-streaming).',
  },
];

const CONTEXT_OPTIONS = [
  { value: 0, label: 'Any context' },
  { value: 32_768, label: '32K+ tokens' },
  { value: 128_000, label: '128K+ tokens' },
  { value: 256_000, label: '256K+ tokens' },
];

const KEYLESS_SET = new Set<ProviderSlug>(KEYLESS_PROVIDERS);

function formatRoleLabel(role: string, idx: number): string {
  switch (role) {
    case 'primary':
      return 'Primary';
    case 'secondary_diverse':
      return 'Diverse #2';
    case 'workhorse_safety':
      return 'Workhorse Safety';
    case 'drafter':
      return 'Stage 1 Drafter';
    case 'verifier':
      return 'Stage 2 Verifier';
    default:
      return idx === 0 ? 'Primary' : `Fallback #${idx}`;
  }
}

/**
 * Interactive multi-provider free failover stack builder powered by the Gen 2 Auto Router:
 * supports cascade strategy selection, hard dead-model (<1% uptime) pruning, and
 * quarantined-endpoint inspection alongside exportable configs.
 */
export function StackBuilderClient({ models }: StackBuilderClientProps) {
  const providersConfig = getProvidersConfig();
  const allSlugs = Object.keys(providersConfig) as ProviderSlug[];

  const [ownedProviders, setOwnedProviders] = useState<ProviderSlug[]>(() =>
    KEYLESS_PROVIDERS.filter((slug) => providersConfig[slug]?.access_mode !== 'harness_only')
  );
  const [task, setTask] = useState<SortCategory>('agentic');
  const [strategy, setStrategy] = useState<CascadeStrategy>('adaptive');
  const [pruneDeadModels, setPruneDeadModels] = useState(true);
  const [showQuarantined, setShowQuarantined] = useState(false);
  const [alwaysFreeOnly, setAlwaysFreeOnly] = useState(true);
  const [testPrompt, setTestPrompt] = useState(
    'Refactor lib/auth.ts to fix the TypeError and add unit tests'
  );
  const [testLoading, setTestLoading] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<RouteSelectionResponse | null>(null);
  const [directApiOnly, setDirectApiOnly] = useState(true);
  const [zeroTrainingOnly, setZeroTrainingOnly] = useState(false);
  const [minContext, setMinContext] = useState(32_768);
  const [activeConfigId, setActiveConfigId] =
    useState<GeneratedStackConfig['id']>('freebench-proxy');

  useEffect(() => {
    const saved = loadMyKeys();
    if (saved.length > 0) {
      setOwnedProviders(saved);
    }
  }, []);

  function updateOwnedProviders(next: ProviderSlug[]) {
    setOwnedProviders(next);
    saveMyKeys(next);
  }

  function toggleProvider(slug: ProviderSlug) {
    const exists = ownedProviders.includes(slug);
    const next = exists
      ? ownedProviders.filter((p) => p !== slug)
      : [...ownedProviders, slug];
    updateOwnedProviders(next);
  }

  const detectedTask =
    TASK_OPTIONS.find((opt) => opt.id === task)?.detectedTask ?? 'agentic-coding';

  const gen2Plan = useMemo(() => {
    const reliability = new ReliabilityEngine(
      pruneDeadModels
        ? DEFAULT_RELIABILITY_POLICY
        : { minUptime7dPct: 0, maxRateLimitReports24h: Number.MAX_SAFE_INTEGER }
    );

    const syntheticAnalysis: PromptAnalysis = {
      task: detectedTask,
      secondaryTask: null,
      complexity:
        detectedTask === 'agentic-coding' ||
        detectedTask === 'reasoning' ||
        detectedTask === 'math'
          ? 'frontier'
          : 'standard',
      confidence: 0.9,
      estimatedInputTokens: 1024,
      estimatedOutputTokens: 2048,
      requiredContextWindow: Math.max(minContext, 4096),
      requiresVision: false,
      requiresTools: detectedTask === 'tool-calling',
      requiresJsonMode: false,
      isMultiTurn: false,
      turnCount: 1,
      signals: [`ui_task:${detectedTask}`],
    };

    return planCascade(
      models,
      syntheticAnalysis,
      {
        requestedModel:
          STRATEGY_OPTIONS.find((s) => s.id === strategy)?.alias ?? 'freebench/auto',
        defaultTask: detectedTask,
        strategy,
        configuredProviders: ownedProviders,
        alwaysFreeOnly,
        zeroTrainingOnly,
        toolsOnly: detectedTask === 'tool-calling',
        minContext,
        maxCandidates: 5,
        directApiOnly,
      },
      reliability
    );
  }, [
    models,
    detectedTask,
    strategy,
    pruneDeadModels,
    ownedProviders,
    alwaysFreeOnly,
    zeroTrainingOnly,
    minContext,
    directApiOnly,
  ]);

  const stack = useMemo(() => {
    const providersCfg = getProvidersConfig();
    const keylessSet = new Set<ProviderSlug>(KEYLESS_PROVIDERS);
    const preferredRoutes = gen2Plan.candidates.map((c) => ({
      canonicalId: c.canonicalId,
      displayName: c.displayName,
      score: c.scores.total,
      offering: c.offering,
      viability: computeSessionViability(c.offering),
      envVar: providersCfg[c.offering.provider_slug]?.env_var ?? 'API_KEY',
      baseUrl: providersCfg[c.offering.provider_slug]?.api_base_url ?? '',
      isKeyless: keylessSet.has(c.offering.provider_slug),
    }));

    const base = buildFallbackStack(models, {
      ownedProviders,
      task,
      alwaysFreeOnly,
      directApiOnly,
      zeroTrainingOnly,
      minContext,
      maxRoutes: 5,
      strategy,
      minUptime7dPct: pruneDeadModels ? DEFAULT_RELIABILITY_POLICY.minUptime7dPct : 0,
      preferredRoutes,
    });

    const selectedStrategyMeta =
      STRATEGY_OPTIONS.find((s) => s.id === strategy) ?? STRATEGY_OPTIONS[0]!;

    const enhancedConfigs = base.configs.map((cfg) => {
      if (cfg.id !== 'freebench-proxy') return cfg;
      const gen2Header =
        `# FreeBench Gen 2 Dynamic Auto-Router (${selectedStrategyMeta.label})\n` +
        `# Virtual model alias: ${selectedStrategyMeta.alias} | Strategy header: X-FreeBench-Strategy: ${strategy}\n` +
        `# Dead/<1% uptime pruning: ${pruneDeadModels ? `ON (min ${DEFAULT_RELIABILITY_POLICY.minUptime7dPct}% 7d uptime)` : 'OFF'}\n\n`;
      return {
        ...cfg,
        code: gen2Header + cfg.code.replace('#   Model:    freebench/auto', `#   Model:    ${selectedStrategyMeta.alias}`),
      };
    });

    return { ...base, configs: enhancedConfigs };
  }, [
    models,
    gen2Plan,
    ownedProviders,
    task,
    strategy,
    pruneDeadModels,
    alwaysFreeOnly,
    directApiOnly,
    zeroTrainingOnly,
    minContext,
  ]);

  const activeConfig =
    stack.configs.find((c) => c.id === activeConfigId) ?? stack.configs[0] ?? null;

  const activeStrategyMeta =
    STRATEGY_OPTIONS.find((s) => s.id === strategy) ?? STRATEGY_OPTIONS[0]!;

  function handleDownload(cfg: GeneratedStackConfig) {
    const blob = new Blob([cfg.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = cfg.filename;
    document.body.appendChild(link);
    link.click();
    recordJourney({
      action: 'stack_download_requested',
      format: cfg.id,
      count: gen2Plan.candidates.length,
    });
    link.remove();
    URL.revokeObjectURL(url);
  }

  const groups: ReadonlyArray<{ title: string; slugs: ProviderSlug[] }> = [
    {
      title: 'Direct API (Keyless)',
      slugs: allSlugs.filter(
        (s) => KEYLESS_SET.has(s) && providersConfig[s].access_mode === 'direct_api'
      ),
    },
    {
      title: 'Direct API (Free Key)',
      slugs: allSlugs.filter(
        (s) =>
          !KEYLESS_SET.has(s) &&
          providersConfig[s].access_mode === 'direct_api' &&
          providersConfig[s].tier_type === 'always_free'
      ),
    },
    {
      title: 'Harness-Only Free',
      slugs: allSlugs.filter((s) => providersConfig[s].access_mode === 'harness_only'),
    },
    {
      title: 'One-Time Trial Credit',
      slugs: allSlugs.filter((s) => providersConfig[s].tier_type === 'trial_credit'),
    },
  ];

  async function runPromptPreview(promptOverride?: string) {
    const promptToRoute = (promptOverride ?? testPrompt).trim();
    if (!promptToRoute) return;
    setTestLoading(true);
    setTestError(null);
    try {
      const res = await fetch('/api/v1/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: promptToRoute }],
          strategy,
          providers: ownedProviders.length > 0 ? ownedProviders : undefined,
          always_free: alwaysFreeOnly,
          direct_api: directApiOnly,
          zero_training: zeroTrainingOnly,
          min_context: minContext > 0 ? minContext : undefined,
          min_uptime_7d: pruneDeadModels ? DEFAULT_RELIABILITY_POLICY.minUptime7dPct : 0,
        }),
      });
      const json = (await res.json()) as RouteSelectionResponse & { error?: string };
      if (!res.ok) {
        setTestResult(null);
        setTestError(json.error ?? `HTTP ${res.status}`);
      } else {
        setTestResult(json);
      }
    } catch (err) {
      setTestResult(null);
      setTestError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setTestLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left column: Keys & Constraints */}
      <section className="min-w-0 space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 lg:col-span-5">
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100">1. Providers You Have Access To</h2>
          </div>
          <div className="flex gap-2 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => updateOwnedProviders([...KEYLESS_PROVIDERS])}
              className="text-cyan-400 hover:underline"
            >
              Keyless (4)
            </button>
            <button
              type="button"
              onClick={() =>
                updateOwnedProviders(
                  allSlugs.filter((s) => providersConfig[s].tier_type === 'always_free')
                )
              }
              className="text-emerald-400 hover:underline"
            >
              All Always-Free
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {groups.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                {group.title}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {group.slugs.map((slug) => {
                  const cfg = providersConfig[slug];
                  const checked = ownedProviders.includes(slug);
                  const isTrial = cfg.tier_type === 'trial_credit';
                  return (
                    <label
                      key={slug}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                        checked
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-zinc-100'
                          : isTrial
                            ? 'border-dashed border-amber-500/35 bg-zinc-950/60 text-zinc-300 hover:border-amber-400/60'
                            : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProvider(slug)}
                          className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-950 accent-emerald-500"
                        />
                        <span className="truncate">
                          {cfg.display_name.replace(' (Free)', '')}
                        </span>
                      </span>
                      {isTrial ? (
                        <span className="font-mono text-[9px] uppercase text-amber-300">
                          Credit
                        </span>
                      ) : null}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Task, Gen 2 Strategy & Guardrails */}
        <div className="space-y-3 border-t border-zinc-800 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">2. Workload &amp; Gen 2 Cascade</h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              <Sparkles className="h-3 w-3" />
              Gen 2 Router
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-zinc-400">
              <span className="block font-mono text-[11px]">Primary Task</span>
              <select
                value={task}
                onChange={(e) => setTask(e.target.value as SortCategory)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
              >
                {TASK_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs text-zinc-400">
              <span className="block font-mono text-[11px]">Minimum Context</span>
              <select
                value={minContext}
                onChange={(e) => setMinContext(Number(e.target.value))}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100"
              >
                {CONTEXT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-xs text-zinc-400">
            <span className="block font-mono text-[11px]">Gen 2 Cascade Strategy</span>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as CascadeStrategy)}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
            >
              {STRATEGY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.alias})
                </option>
              ))}
            </select>
            <span className="block text-[11px] text-zinc-400">{activeStrategyMeta.desc}</span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPruneDeadModels((prev) => !prev)}
              aria-pressed={pruneDeadModels}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                pruneDeadModels
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/50 bg-amber-500/10 text-amber-300'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Prune Dead/&lt;1% Models</span>
            </button>

            <button
              type="button"
              onClick={() => setAlwaysFreeOnly((prev) => !prev)}
              aria-pressed={alwaysFreeOnly}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                alwaysFreeOnly
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300'
              }`}
            >
              <InfinityIcon className="h-3.5 w-3.5" />
              <span>Always Free Only</span>
            </button>

            <button
              type="button"
              onClick={() => setDirectApiOnly((prev) => !prev)}
              aria-pressed={directApiOnly}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                directApiOnly
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Direct API Only</span>
            </button>

            <button
              type="button"
              onClick={() => setZeroTrainingOnly((prev) => !prev)}
              aria-pressed={zeroTrainingOnly}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                zeroTrainingOnly
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Zero Data Training</span>
            </button>
          </div>
        </div>
      </section>

      {/* Right column: Gen 2 Cascade Chain + Quarantined Models + Exportable Configs */}
      <section className="min-w-0 space-y-4 lg:col-span-7">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Gen 2 Dynamic Cascade ({gen2Plan.candidates.length} healthy routes)
              </h2>
              <p className="font-mono text-[11px] text-zinc-400">
                Strategy: <span className="text-cyan-300">{gen2Plan.strategy}</span>
                {gen2Plan.hedgeDelayMs ? ` · Hedge race @ ${gen2Plan.hedgeDelayMs}ms` : ''}
                {gen2Plan.verifyPair
                  ? ` · Verify pair: ${gen2Plan.verifyPair.drafter.displayName} → ${gen2Plan.verifyPair.verifier.displayName}`
                  : ''}
              </p>
            </div>
            {gen2Plan.prunedCount > 0 ? (
              <button
                type="button"
                onClick={() => setShowQuarantined((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-1 font-mono text-[11px] text-red-300 hover:bg-red-500/15"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{gen2Plan.prunedCount} Dead/Flaky Pruned</span>
                {showQuarantined ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            ) : null}
          </div>

          {showQuarantined && gen2Plan.prunedReasons.length > 0 ? (
            <div className="mt-3 rounded-lg border border-red-500/25 bg-red-950/20 p-3">
              <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-red-300">
                Quarantined Endpoints (Excluded from Cascade)
              </div>
              <div className="max-h-40 space-y-1 overflow-auto font-mono text-[11px]">
                {gen2Plan.prunedReasons.slice(0, 20).map((q) => (
                  <div
                    key={`${q.key}-${q.reason}`}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/15 pb-1 last:border-b-0"
                  >
                    <span className="text-zinc-200">{q.key}</span>
                    <span className="text-red-300">
                      {q.uptime7d != null ? `${q.uptime7d.toFixed(1)}% 7d · ` : ''}
                      {q.reason}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {gen2Plan.candidates.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              No healthy models satisfy all current constraints. Try selecting more providers,
              disabling Zero Data Training, or lowering minimum context.
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {gen2Plan.candidates.map((candidate, idx) => {
                const limits = resolveEffectiveLimits(candidate.offering);
                const viability = computeSessionViability(candidate.offering);
                return (
                  <div
                    key={`${candidate.offering.provider_slug}-${candidate.offering.provider_model_id}-${idx}`}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            idx === 0
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : candidate.role === 'secondary_diverse' ||
                                  candidate.role === 'workhorse_safety'
                                ? 'bg-cyan-500/15 text-cyan-300'
                                : 'bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          {formatRoleLabel(candidate.role, idx)}
                        </span>
                        <Link
                          href={`/models/${encodeURIComponent(candidate.canonicalId)}`}
                          className="text-sm font-semibold text-zinc-100 hover:text-emerald-400"
                        >
                          {candidate.displayName}
                        </Link>
                        <span className="font-mono text-xs text-cyan-300">
                          Gen2 {candidate.scores.total.toFixed(1)}
                        </span>
                        {candidate.offering.uptime_7d != null ? (
                          <span className="font-mono text-[11px] text-emerald-400">
                            {candidate.offering.uptime_7d.toFixed(1)}% 7d
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <ProviderBadge offering={candidate.offering} compact />
                        <SessionViabilityBadge viability={viability} compact />
                        <span className="font-mono text-[11px] text-zinc-400">
                          {limits.rpmLabel} · {limits.rpdLabel}
                          {limits.tpmInt !== null
                            ? ` · ${formatCompactNumber(limits.tpmInt)} TPM`
                            : ''}
                        </span>
                      </div>
                    </div>

                    <code className="min-w-0 break-all font-mono text-[11px] text-zinc-300">
                      {candidate.offering.provider_model_id}
                    </code>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Test Your Prompt (Live Gen 2 Router)
              </h2>
              <p className="font-mono text-[11px] text-zinc-400">
                Calls POST /api/v1/route with your active constraints
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
              {[
                {
                  label: 'Agentic Code',
                  text: 'Refactor lib/auth.ts to fix the TypeError and add unit tests',
                },
                {
                  label: 'Math Proof',
                  text: 'Prove using induction that sum of 1/n^2 converges.',
                },
                { label: 'Quick Chat', text: 'hi' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTestPrompt(preset.text);
                    void runPromptPreview(preset.text);
                  }}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-zinc-300 hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={testPrompt}
              onChange={(e) => setTestPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runPromptPreview();
              }}
              placeholder="Paste a prompt to preview live Gen 2 routing..."
              className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={testLoading || !testPrompt.trim()}
              onClick={() => void runPromptPreview()}
              className="rounded-lg bg-emerald-500 px-3.5 py-2 font-mono text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
            >
              {testLoading ? 'Routing…' : 'Route Prompt'}
            </button>
          </div>

          {testError ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300">
              {testError}
            </div>
          ) : null}

          {testResult ? (
            <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-cyan-300">
                  task: {testResult.analysis?.task ?? testResult.task}
                </span>
                <span className="rounded border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-violet-300">
                  complexity: {testResult.analysis?.complexity ?? 'standard'}
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                  strategy: {testResult.strategy}
                </span>
                <span className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-300">
                  pruned dead: {testResult.pruned_dead_count}
                </span>
              </div>

              {testResult.recommended ? (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-100">
                      Recommended: {testResult.recommended.display_name}
                    </span>
                    <code className="break-all font-mono text-[11px] text-emerald-300">
                      {testResult.recommended.provider_slug}:
                      {testResult.recommended.provider_model_id}
                    </code>
                  </div>
                  {testResult.fallbacks.length > 0 ? (
                    <div className="font-mono text-[11px] text-zinc-400">
                      Fallbacks:{' '}
                      {testResult.fallbacks
                        .map((f) => `${f.provider_slug}:${f.provider_model_id}`)
                        .join(' → ')}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {activeConfig ? (
          <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
              <div className="flex flex-wrap gap-1.5">
                {stack.configs.map((cfg) => (
                  <button
                    key={cfg.id}
                    type="button"
                    onClick={() => setActiveConfigId(cfg.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      activeConfig.id === cfg.id
                        ? 'bg-emerald-500 font-semibold text-zinc-950'
                        : 'bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {cfg.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <CopyButton
                  journeyFormat={activeConfig.id}
                  text={activeConfig.code}
                  label={`Copy ${activeConfig.filename}`}
                />
                <button
                  type="button"
                  onClick={() => handleDownload(activeConfig)}
                  className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-200 hover:border-emerald-500/60 hover:text-emerald-300"
                >
                  <Download className="h-3 w-3" />
                  <span>{activeConfig.filename}</span>
                </button>
              </div>
            </div>

            {activeConfig.id === 'freebench-proxy' ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-zinc-300">
                <span>
                  100% local on <code className="font-mono text-emerald-300">127.0.0.1:4141</code>{' '}
                  · Gen 2 prompt-aware routing · Automatically quarantines &lt;1% / flaky endpoints
                  and rotates on 429s.
                </span>
                <Link
                  href="/proxy"
                  className="font-mono text-[11px] font-semibold text-emerald-400 hover:underline"
                >
                  How Local Proxy Works →
                </Link>
              </div>
            ) : null}

            <pre className="max-h-96 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-200">
              <code>{activeConfig.code}</code>
            </pre>
          </div>
        ) : null}
      </section>
    </div>
  );
}
