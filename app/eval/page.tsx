import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { ArrowLeft, Code2, Cpu, FlaskConical, ListChecks, Wrench } from 'lucide-react';
import { EvalExplorerClient } from '@/components/eval/EvalExplorerClient';
import { getEvalRuns, getLeaderboardData } from '@/lib/data/queries';
import { computePearsonR, computeSpearmanRho } from '@/lib/evals/runner';
import { FB_EVAL_SUITE_VERSION } from '@/lib/evals/types';

export const revalidate = 21600;

export const metadata: Metadata = pageMetadata(
  '/eval',
  'FB-Eval v2 Explorer — Deterministic Stealth Model Benchmarks',
  'Inspect live deterministic FB-Eval v2 scores across Coding, Tool Calling, IFEval, and Reasoning with sandboxed grading and full 20-prompt pass/fail breakdowns.',
);

const PILLARS = [
  {
    title: 'Coding (35%)',
    icon: Code2,
    color: 'text-cyan-400',
    desc: '6 frontier JS/TS implementation & debugging tasks executed inside an isolated Node VM sandbox with hidden unit assertions.',
  },
  {
    title: 'Tool Calling (20%)',
    icon: Wrench,
    color: 'text-amber-400',
    desc: '4 multi-turn pagination, error recovery, dependency-DAG, and policy triage tool orchestration tasks.',
  },
  {
    title: 'IFEval (15%)',
    icon: ListChecks,
    color: 'text-emerald-400',
    desc: '4 strict structural constraints (acrostics, XML+JSON checksums, CSV FX dedup, grounded conflict resolution).',
  },
  {
    title: 'Reasoning (30%)',
    icon: Cpu,
    color: 'text-violet-400',
    desc: '6 parameterized algorithmic, VM-trace, CSP, Nim-Grundy, and modular matrix problems seeded monthly.',
  },
] as const;

export default async function EvalExplorerPage() {
  const [{ models }, runs] = await Promise.all([
    getLeaderboardData(),
    getEvalRuns(250),
  ]);

  const modelMap = Object.fromEntries(
    models.map((m) => [
      m.canonical_id,
      {
        displayName: m.display_name,
        freebenchScore: m.freebench_score,
        contextWindow: m.context_window,
      },
    ])
  );

  const uniqueModelsCount = new Set(runs.map((r) => r.canonical_id)).size;

  // Compute live anchor correlation across evaluated models that also have a FreeBench Composite
  const anchorPairs = models
    .filter(
      (m) =>
        typeof m.freebench_score === 'number' && typeof m.fb_eval_score === 'number'
    )
    .map((m) => ({
      x: m.freebench_score as number,
      y: m.fb_eval_score as number,
    }));

  const spearmanRho = computeSpearmanRho(anchorPairs);
  const pearsonR = computePearsonR(anchorPairs);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Leaderboard</span>
        </Link>
        <Link
          href="/?view=unranked"
          className="font-mono text-xs text-violet-300 hover:underline"
        >
          View Stealth &amp; Unranked Radar →
        </Link>
      </div>

      {/* Hero */}
      <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/35 bg-violet-500/10 px-3 py-1 font-mono text-[11px] text-violet-200">
          <FlaskConical className="h-3.5 w-3.5" />
          <span>FB-Eval {FB_EVAL_SUITE_VERSION} · Deterministic Self-Eval</span>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
          Transparent Benchmark Explorer for Stealth &amp; New Free Models
        </h1>

        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          New and stealth models often launch weeks before Epoch ECI, LiveBench, or BFCL publish
          scores. FB-Eval v2 runs 20 deterministic, monthly-seeded prompts at{' '}
          <code className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-xs text-zinc-100">
            temperature: 0
          </code>{' '}
          with sandboxed code execution and zero LLM-as-a-judge bias. Third-party{' '}
          <code className="rounded bg-zinc-950 px-1.5 py-0.5 font-mono text-xs text-zinc-100">
            freebench_score
          </code>{' '}
          remains strictly independent.
        </p>

        {/* Live Stats Strip */}
        <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-4">
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="font-mono text-[10px] uppercase text-zinc-400">Models Evaluated</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-zinc-100">
              {uniqueModelsCount}
            </div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="font-mono text-[10px] uppercase text-zinc-400">Stored Eval Runs</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-zinc-100">{runs.length}</div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="font-mono text-[10px] uppercase text-zinc-400">Active Suite</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-violet-300">
              {FB_EVAL_SUITE_VERSION}
            </div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="font-mono text-[10px] uppercase text-zinc-400">
              Anchor Correlation
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-200">
              {anchorPairs.length >= 2 && spearmanRho !== null
                ? `ρ=${spearmanRho.toFixed(2)} · r=${pearsonR?.toFixed(2) ?? '—'} (n=${anchorPairs.length})`
                : `${anchorPairs.length}/2 anchors`}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Pillar Methodology */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          4 Deterministic Pillars
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.title}
                className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
              >
                <div className={`flex items-center gap-2 font-mono text-xs font-semibold ${p.color}`}>
                  <Icon className="h-4 w-4" />
                  <span>{p.title}</span>
                </div>
                <p className="text-xs leading-relaxed text-zinc-400">{p.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Runs Explorer */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Live Evaluation Runs &amp; Prompt Breakdown
        </h2>
        <EvalExplorerClient runs={runs} modelMap={modelMap} />
      </section>
    </div>
  );
}
