import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Compass,
  ExternalLink,
  Eye,
  GitCompare,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { CopyButton } from '@/components/CopyButton';
import { EndpointHealthBadge } from '@/components/EndpointHealthBadge';
import { PromptBreakdownToggle } from '@/components/eval/PromptBreakdownToggle';
import { JsonLd } from '@/components/JsonLd';
import { PaidEscapeHatchCard } from '@/components/PaidEscapeHatchCard';
import { ResetCountdown } from '@/components/ResetCountdown';
import { ScoreBar } from '@/components/ScoreBar';
import { SessionViabilityBadge } from '@/components/SessionViabilityBadge';
import { SnippetPanel } from '@/components/SnippetPanel';
import { getLatestEvalRunForModel, getModelById } from '@/lib/data/queries';
import { formatContextWindow, formatRelativeTime, formatScore } from '@/lib/format';
import {
  getPrimaryLimitsSummary,
  getUnrankedReason,
  isRankedModel,
} from '@/lib/leaderboard/display';
import {
  computeSessionViability,
  formatCompactNumber,
  resolveEffectiveLimits,
  sortProviderOfferings,
} from '@/lib/providers/limits';
import { getProvidersConfig } from '@/lib/providers/types';
import { classifyEvalRunStatus } from '@/lib/evals/status';
import { getSiteUrl } from '@/lib/site';
import { pageMetadata } from '@/lib/seo';
import { isProviderObservationStale } from '@/lib/seo-providers';
import { ModelDetailSnapshot } from '@/components/research/ModelDetailSnapshot';
import { ModelPinButton } from '@/components/research/ModelPinButton';

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ canonicalId: string }>;
}): Promise<Metadata> {
  const { canonicalId } = await params;
  const { model } = await getModelById(canonicalId);

  if (!model) {
    return { title: 'Model Not Found' };
  }

  const sortedProviders = sortProviderOfferings(model.providers);
  const providerNames = sortedProviders.map((p) => p.provider_slug).join(', ');
  return pageMetadata(
    `/models/${encodeURIComponent(model.canonical_id)}`,
    `${model.display_name} Free API Providers and Benchmarks`,
    `Compare listed ${model.display_name} access on ${providerNames}, including model IDs, usage limits, context and available benchmark scores.`,
  );
}

export default async function ModelDetailPage({
  params,
}: {
  params: Promise<{ canonicalId: string }>;
}) {
  const { canonicalId } = await params;
  const { model, latestSync, isDemoData } = await getModelById(canonicalId);
  if (!model) notFound();

  const latestEvalRun = await getLatestEvalRunForModel(model.canonical_id);
  const providersConfig = getProvidersConfig();
  const sortedProviders = sortProviderOfferings(model.providers);
  const bestProvider = sortedProviders[0];
  const siteUrl = getSiteUrl();

  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Model catalog', item: `${siteUrl}/models` },
      { '@type': 'ListItem', position: 2, name: model.display_name },
    ],
  };

  return (
    <div className="space-y-4 min-[480px]:space-y-3 sm:space-y-6">
      <JsonLd data={breadcrumbs} />

      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
        <Link
          href="/models"
          className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Models</span>
        </Link>
        <span aria-hidden="true" className="text-zinc-400">›</span>
        <span className="font-semibold text-zinc-700">{model.display_name}</span>
      </div>

      {/* Model Header */}
      <section className="space-y-3 min-[480px]:space-y-2 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 data-journey-entity={model.canonical_id} className="text-[20px] font-extrabold tracking-tight text-zinc-50 min-[480px]:text-[22px]">{model.display_name}</h1>
              {bestProvider ? <span className="text-[10px] font-semibold text-zinc-500">By {providersConfig[bestProvider.provider_slug].display_name.replace(' (Free)', '')}</span> : null}
              {bestProvider?.tier_type === 'always_free' ? <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-800">Free tier</span> : null}
              {bestProvider?.tier_type === 'trial_credit' ? <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-800">Trial credit</span> : null}
              {model.is_open_weights ? (
                <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[9px] font-semibold text-zinc-300">
                  Open Weights
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-zinc-400">
              <span>{model.canonical_id}</span>
              {model.family ? <span>· Family: {model.family}</span> : null}
              {model.parameter_count ? <span>· Params: {model.parameter_count}</span> : null}
              <span>· Context: {formatContextWindow(model.context_window)}</span>
              {model.supports_tools ? (
                <span className="inline-flex items-center gap-1 text-cyan-300">
                  <Wrench className="h-3.5 w-3.5" /> Tool Calling
                </span>
              ) : null}
              {model.supports_vision ? (
                <span className="inline-flex items-center gap-1 text-violet-300">
                  <Eye className="h-3.5 w-3.5" /> Vision
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link
              href={`/compare?models=${encodeURIComponent(model.canonical_id)}`}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-1.5 text-[9px] font-bold text-white hover:bg-emerald-800"
            >
              <GitCompare className="h-3 w-3" />
              <span>Compare this model</span>
            </Link>
            <ModelPinButton model={model} />
          </div>
        </div>

        <p className="max-w-3xl text-[10px] leading-4 text-zinc-500">Provider access, usage limits, and benchmark coverage shown below reflect the latest available FreeBench catalog evidence.</p>
        <p className="font-mono text-[9px] text-zinc-400">Coverage: {model.benchmark_coverage}/3 pillars · Synced {formatRelativeTime(latestSync?.completed_at ?? model.updated_at)}</p>

        <ModelDetailSnapshot model={model} offering={bestProvider ?? null} updatedAt={latestSync?.completed_at ?? model.updated_at} />

        {/* Best Free Route Quick-Use Card */}
        {bestProvider ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                  Best Free Route
                </span>
                <span className="text-xs font-semibold text-zinc-100">
                  {providersConfig[bestProvider.provider_slug].display_name}
                </span>
                <SessionViabilityBadge
                  viability={computeSessionViability(bestProvider)}
                  compact
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-300">
                <code className="max-w-[260px] truncate rounded bg-zinc-950 px-1.5 py-0.5 text-zinc-200">
                  {bestProvider.provider_model_id}
                </code>
                <CopyButton text={bestProvider.provider_model_id} label="Copy ID" />
                <span className="text-zinc-400">· {getPrimaryLimitsSummary(bestProvider)}</span>
              </div>
            </div>
            <a
              href={bestProvider.signup_url}
              data-journey-provider={bestProvider.provider_slug}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
            >
              <span>API Key</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : null}

        {/* Metrics Grid / Unranked Callout */}
        {!isRankedModel(model) ? (
          <div className="mt-5 space-y-3">
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
              <Compass className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div className="space-y-1">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  {getUnrankedReason(model).badge}
                </div>
                <p className="text-zinc-200">{getUnrankedReason(model).detail}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {model.freebench_score !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">FreeBench Composite</div>
                  <div className="mt-1">
                    <ScoreBar value={model.freebench_score} accent="emerald" />
                  </div>
                </div>
              ) : null}
              {model.agentic_coding_score !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">Agentic Coding</div>
                  <div className="mt-1">
                    <ScoreBar value={model.agentic_coding_score} accent="cyan" />
                  </div>
                </div>
              ) : null}
              {model.livebench_global !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">LiveBench Global</div>
                  <div className="mt-1">
                    <ScoreBar value={model.livebench_global} accent="cyan" />
                  </div>
                </div>
              ) : null}
              {model.bfcl_overall !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">BFCL Tool Use</div>
                  <div className="mt-1">
                    <ScoreBar value={model.bfcl_overall} accent="amber" />
                  </div>
                </div>
              ) : null}
              {model.eci_score !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">Epoch ECI</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                    {formatScore(model.eci_score)}
                  </div>
                </div>
              ) : null}
              {model.livebench_coding !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">LiveBench Coding</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                    {formatScore(model.livebench_coding)}
                  </div>
                </div>
              ) : null}
              {model.livebench_reasoning !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">LiveBench Reasoning</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                    {formatScore(model.livebench_reasoning)}
                  </div>
                </div>
              ) : null}
              {model.livebench_math !== null ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">LiveBench Math</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                    {formatScore(model.livebench_math)}
                  </div>
                </div>
              ) : null}
              {typeof model.swebench_verified === 'number' ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">SWE-bench Verified</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                    {formatScore(model.swebench_verified)}%
                  </div>
                </div>
              ) : null}
              {typeof model.aider_polyglot === 'number' ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] text-zinc-400">Aider Polyglot</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-zinc-100">
                    {formatScore(model.aider_polyglot)}%
                  </div>
                </div>
              ) : null}
            </div>

            {model.benchmark_coverage < 3 ? (
              <p className="font-mono text-[11px] text-zinc-400">
                Awaiting:{' '}
                {[
                  model.eci_score === null ? 'Epoch ECI' : null,
                  model.livebench_global === null ? 'LiveBench' : null,
                  model.bfcl_overall === null ? 'BFCL' : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            ) : null}
          </div>
        )}

        {/* FB-Eval v2 Card (shown for both ranked and unranked models when scored) */}
        {typeof model.fb_eval_score === 'number' ? (
          <div className="mt-4 rounded-xl border border-violet-500/30 bg-violet-500/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-violet-200">
                  FB-Eval {model.fb_eval_version ?? 'v2'} (Deterministic Self-Eval)
                </span>
                <Link
                  href="/eval"
                  className="font-mono text-[11px] text-violet-300 hover:underline"
                >
                  Explorer →
                </Link>
              </div>
              <span className="font-mono text-base font-bold text-violet-100">
                {model.fb_eval_score.toFixed(1)}
              </span>
            </div>
            <div className="mt-1.5 font-mono text-xs text-zinc-300">
              Code {formatScore(model.fb_eval_coding)} · Tools {formatScore(model.fb_eval_tools)} ·
              IFEval {formatScore(model.fb_eval_if)} · Logic {formatScore(model.fb_eval_reasoning)}
            </div>
            {latestEvalRun &&
            classifyEvalRunStatus(latestEvalRun).status !== 'completed' ? (
              <div className="mt-2 font-mono text-[11px] text-amber-300">
                Latest re-eval attempt on {latestEvalRun.provider_slug} did not complete (
                {classifyEvalRunStatus(latestEvalRun).label}); retaining last completed score above.
              </div>
            ) : null}
            {latestEvalRun && Array.isArray(latestEvalRun.prompt_results) ? (
              <PromptBreakdownToggle
                results={latestEvalRun.prompt_results}
                passedCount={latestEvalRun.passed_count}
                totalCount={latestEvalRun.total_count}
              />
            ) : null}
          </div>
        ) : latestEvalRun ? (
          (() => {
            const statusInfo = classifyEvalRunStatus(latestEvalRun);
            const isCompleted = statusInfo.status === 'completed';
            return (
              <div
                className={`mt-4 rounded-xl border p-4 ${
                  isCompleted
                    ? 'border-violet-500/30 bg-violet-500/10'
                    : 'border-amber-500/35 bg-amber-500/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-xs font-semibold ${
                        isCompleted ? 'text-violet-200' : 'text-amber-200'
                      }`}
                    >
                      FB-Eval {latestEvalRun.suite_version} · {statusInfo.label} on{' '}
                      {latestEvalRun.provider_slug}
                    </span>
                    <Link
                      href="/eval"
                      className={`font-mono text-[11px] hover:underline ${
                        isCompleted ? 'text-violet-300' : 'text-amber-300'
                      }`}
                    >
                      Explorer →
                    </Link>
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold ${
                      isCompleted ? 'text-violet-100' : 'text-amber-200'
                    }`}
                  >
                    {isCompleted
                      ? `${formatScore(latestEvalRun.overall_score)} (${latestEvalRun.passed_count}/${latestEvalRun.total_count})`
                      : `${statusInfo.attemptedCount}/${latestEvalRun.total_count} attempted`}
                  </span>
                </div>
                {statusInfo.abortReason ? (
                  <div className="mt-1.5 font-mono text-xs text-zinc-300">
                    Reason: {statusInfo.abortReason}
                  </div>
                ) : null}
                {Array.isArray(latestEvalRun.prompt_results) ? (
                  <PromptBreakdownToggle
                    results={latestEvalRun.prompt_results}
                    passedCount={latestEvalRun.passed_count}
                    totalCount={latestEvalRun.total_count}
                  />
                ) : null}
              </div>
            );
          })()
        ) : null}
      </section>

      {/* Free Providers Table */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-100">
          Listed Free-Tier Options for {model.display_name} ({sortedProviders.length})
        </h2>
        <p className="text-sm text-zinc-400">
          {isDemoData ? 'This seed snapshot contains historical catalog listings. ' : ''}
          Tool support is provider-declared. A successful probe shows that one basic
          request passed at the time shown. Agent setup and tool reliability require
          separate checks. See the <Link className="text-emerald-300 underline" href="/guides">setup guides</Link> and{' '}
          <Link className="text-emerald-300 underline" href="/research/free-llm-availability">probe methodology</Link>.
        </p>
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/40">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/70 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Tier</th>
                <th className="px-4 py-3">Exact API Model ID</th>
                <th className="px-4 py-3">Limits & Viability</th>
                <th className="px-4 py-3">Privacy</th>
                <th className="px-4 py-3">Context</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {sortedProviders.map((offering) => {
                const cfg = providersConfig[offering.provider_slug];
                const limits = resolveEffectiveLimits(offering);
                const viability = computeSessionViability(offering);
                const privacyVaries = ['openrouter', 'opencode', 'kilo'].includes(offering.provider_slug);
                return (
                  <tr key={`${offering.provider_slug}-${offering.provider_model_id}`}>
                    <td className="px-4 py-3 text-xs font-semibold text-zinc-100">
                      <Link
                        href={`/providers/${offering.provider_slug}`}
                        className="hover:text-emerald-400"
                      >
                        {cfg.display_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {offering.tier_type === 'trial_credit' ? (
                          <span
                            title={cfg.tier_note}
                            className="inline-block rounded border border-dashed border-amber-500/50 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] text-amber-200"
                          >
                            One-Time Credit
                          </span>
                        ) : (
                          <span
                            title={cfg.tier_note}
                            className="inline-block rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300"
                          >
                            Always Free
                          </span>
                        )}
                        {cfg.access_mode === 'harness_only' ? (
                          <span className="inline-block rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                            Harness-Only ({cfg.harness_name ?? cfg.display_name})
                          </span>
                        ) : (
                          <span className="inline-block rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                            Direct API
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                      <div className="flex items-center gap-2">
                        <span>{offering.provider_model_id}</span>
                        <CopyButton text={offering.provider_model_id} />
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-400">
                        Tools {offering.supports_tools === null ? 'unspecified' : offering.supports_tools ? 'declared' : 'listed as unsupported'}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <SessionViabilityBadge viability={viability} compact />
                          <ResetCountdown
                            resetTz={limits.quotaResetTz}
                            fallbackLabel={limits.quotaResetLabel}
                          />
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {limits.rpmLabel} · {limits.rpdLabel}
                          {limits.tpmInt !== null ? ` · ${formatCompactNumber(limits.tpmInt)} TPM` : ''}
                          {limits.tpdInt !== null ? ` · ${formatCompactNumber(limits.tpdInt)} TPD` : ''}
                        </div>
                        <EndpointHealthBadge offering={offering} />
                        <div className="text-[11px] text-zinc-400">
                          Catalog seen <time dateTime={offering.last_checked_at}>{offering.last_checked_at.slice(0, 10)} UTC</time>
                          {isProviderObservationStale(offering.last_checked_at) ? ' · stale' : ''}
                        </div>
                        {!isDemoData && offering.last_probe_at && typeof offering.last_probe_ok === 'boolean' ? (
                          <div className="text-[11px] text-zinc-400">
                            Probe {offering.last_probe_ok ? 'passed' : 'failed'}{' '}
                            <time dateTime={offering.last_probe_at}>{offering.last_probe_at.slice(0, 16).replace('T', ' ')} UTC</time>
                          </div>
                        ) : <div className="text-[11px] text-zinc-400">No current probe evidence</div>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {privacyVaries ? (
                        <Link className="text-xs text-emerald-300 underline" href={`/providers/${offering.provider_slug}`}>
                          Check model and routing terms
                        </Link>
                      ) : offering.trains_on_data ? (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] text-rose-300">
                          <ShieldAlert className="h-3 w-3" /> Trains on data
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                          <ShieldCheck className="h-3 w-3" /> Zero training
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-300">
                      {formatContextWindow(offering.context_window ?? model.context_window)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <a
                        href={`/go/${offering.provider_slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300"
                      >
                        <span>Get Key</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <PaidEscapeHatchCard canonicalId={model.canonical_id} displayName={model.display_name} />

      <SnippetPanel providers={sortedProviders} canonicalId={model.canonical_id} />
    </div>
  );
}
