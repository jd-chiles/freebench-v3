'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Mountain, Search } from 'lucide-react';
import { APP_VERSION_TAG } from '@/lib/version';

const NAV_LINKS = [
  { href: '/models', label: 'Models' },
  { href: '/providers', label: 'Providers' },
  { href: '/benchmarks', label: 'Benchmarks' },
  { href: '/research', label: 'Research' },
  { href: '/guides', label: 'Guides' },
] as const;

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-700/70 bg-zinc-950/95 backdrop-blur-sm">
      <div className="mx-auto flex h-[58px] max-w-7xl items-center justify-between gap-5 px-4 min-[480px]:max-[639px]:h-[38px] min-[480px]:max-[639px]:gap-2 sm:px-6 lg:px-8">
        <Link href="/models" className="flex min-w-0 items-center gap-2.5 min-[480px]:max-[639px]:gap-1.5" aria-label="FreeBench Research Atlas for Free AI">
          <Mountain aria-hidden="true" className="h-7 w-7 shrink-0 fill-emerald-500/10 text-emerald-600 min-[480px]:max-[639px]:h-5 min-[480px]:max-[639px]:w-5" strokeWidth={2.3} />
          <span className="min-w-0 leading-tight">
            <span className="flex items-center gap-2 text-[17px] font-extrabold tracking-tight text-zinc-50 min-[480px]:max-[639px]:text-[15px]">
              FreeBench
              <span className="hidden rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 font-mono text-[9px] font-medium text-zinc-500 md:inline-flex">{APP_VERSION_TAG}</span>
            </span>
            <span className="block text-[9px] font-medium text-zinc-400 min-[480px]:max-[639px]:text-[8px]">Research Atlas for Free AI</span>
          </span>
        </Link>

        <nav className="hidden h-full items-center gap-5 min-[480px]:flex min-[480px]:gap-2 md:gap-5" aria-label="Primary">
          {NAV_LINKS.map(({ href, label }) => {
            const active = pathname === href || (href === '/models' && pathname.startsWith('/models/'));
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-full items-center border-b-2 px-0.5 pt-0.5 text-[12px] font-semibold transition-colors min-[480px]:text-[9px] md:text-[12px] ${
                  active
                    ? 'border-emerald-600 text-zinc-50'
                    : 'border-transparent text-zinc-500 hover:text-zinc-100'
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <Link href="/models" aria-label="Search free AI models" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 min-[480px]:h-7 min-[480px]:w-7 md:h-9 md:w-9">
          <Search aria-hidden="true" className="h-[18px] w-[18px] min-[480px]:h-4 min-[480px]:w-4 md:h-[18px] md:w-[18px]" />
        </Link>
      </div>

      <nav className="flex gap-5 overflow-x-auto border-t border-zinc-800/50 px-4 min-[480px]:hidden" aria-label="Mobile primary">
        {NAV_LINKS.map(({ href, label }) => {
          const active = pathname === href || (href === '/models' && pathname.startsWith('/models/'));
          return (
            <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`shrink-0 border-b-2 px-0.5 py-2 text-xs font-semibold ${active ? 'border-emerald-600 text-zinc-50' : 'border-transparent text-zinc-500'}`}>
              {label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
