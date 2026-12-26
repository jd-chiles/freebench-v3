import Link from 'next/link';
import { TASK_DEFINITIONS } from '@/lib/data/queries';
import { getProvidersConfig } from '@/lib/providers/types';
import type { ProviderSlug } from '@/lib/supabase/types';
import { APP_VERSION_TAG } from '@/lib/version';
import { NewsletterSignup } from './NewsletterSignup';
import { Mountain } from 'lucide-react';

export function Footer() {
  const providersConfig = getProvidersConfig();
  const providerSlugs = Object.keys(providersConfig) as ProviderSlug[];

  return (
    <footer className="mt-12 border-t border-zinc-800/80 bg-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-4 lg:px-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-emerald-500/15 text-emerald-400">
              <Mountain className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span>FreeBench {APP_VERSION_TAG}</span>
          </div>
          <p className="text-xs leading-relaxed text-zinc-400">
            Free-tier API listings across {providerSlugs.length} providers, with independent
            Epoch AI, LiveBench, and BFCL benchmark evidence.
          </p>
          <div className="flex flex-wrap gap-3 pt-1 font-mono text-[11px] text-zinc-500">
            <Link href="/proxy" className="hover:text-zinc-300">
              Local Proxy
            </Link>
            <Link href="/eval" className="hover:text-zinc-300">
              FB-Eval
            </Link>
            <Link href="/changelog" className="hover:text-zinc-300">
              Changelog
            </Link>
            <Link href="/status" className="hover:text-zinc-300">
              Sync Status
            </Link>
            <Link href="/feed.xml" className="hover:text-zinc-300">
              RSS Feed
            </Link>
            <Link href="/llms.txt" className="hover:text-zinc-300">
              llms.txt
            </Link>
            <Link href="/api/v1/models" className="hover:text-zinc-300">
              JSON API
            </Link>
            <Link href="/sitemap.xml" className="hover:text-zinc-300">
              Sitemap
            </Link>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Best Free By Task
          </h3>
          <ul className="space-y-1.5 text-xs text-zinc-400">
            {TASK_DEFINITIONS.map(({ slug, shortLabel }) => (
              <li key={slug}>
                <Link href={`/best/${slug}`} className="hover:text-emerald-400">
                  {shortLabel}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Free Providers ({providerSlugs.length})
          </h3>
          <ul className="grid grid-cols-2 gap-1.5 text-xs text-zinc-400">
            {providerSlugs.map((slug) => (
              <li key={slug}>
                <Link href={`/providers/${slug}`} className="hover:text-emerald-400">
                  {providersConfig[slug].display_name.replace(' (Free)', '')}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <NewsletterSignup />
      </div>
    </footer>
  );
}
