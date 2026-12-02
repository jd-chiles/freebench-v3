import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { StackBuilderClient } from '@/components/stack/StackBuilderClient';
import { getLeaderboardData } from '@/lib/data/queries';

export const revalidate = 21600;

export const metadata: Metadata = pageMetadata(
  '/stack',
  'Free LLM Fallback Stack Builder (Local Proxy, LiteLLM & OpenCode)',
  'Combine multiple zero-cost Direct API providers into a self-healing 429 failover stack for FreeBench Local Proxy, LiteLLM, OpenCode, and TypeScript.',
);

export default async function StackBuilderPage() {
  const { models } = await getLeaderboardData();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Leaderboard</span>
        </Link>
        <Link
          href="/proxy"
          className="font-mono text-xs text-emerald-400 hover:underline"
        >
          How Local Proxy Works →
        </Link>
      </div>

      <section className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
          Multi-Provider Free Fallback Stack Builder
        </h1>
        <p className="max-w-3xl text-sm text-zinc-400">
          One free provider rate-limits quickly during long coding loops. Select the free keys you
          already have (or start with keyless Direct APIs) to launch the{' '}
          <Link href="/proxy" className="text-emerald-400 hover:underline">
            FreeBench Local Proxy
          </Link>{' '}
          or export ready-to-paste failover configs for LiteLLM, OpenCode, and TypeScript.
        </p>
      </section>

      <StackBuilderClient models={models} />
    </div>
  );
}
