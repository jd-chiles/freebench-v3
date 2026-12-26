'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import { formatRelativeTime } from '@/lib/format';

interface NavbarProps {
  isDemoData: boolean;
  latestSyncAt: string | null;
  latestStatus: 'running' | 'success' | 'partial' | 'failed' | null;
}

const NAV_LINKS = [
  { href: '/models', label: 'Models' },
  { href: '/providers', label: 'Providers' },
  { href: '/benchmarks', label: 'Benchmarks' },
  { href: '/research', label: 'Research' },
  { href: '/guides', label: 'Guides' },
] as const;

export function Navbar({ isDemoData, latestSyncAt, latestStatus }: NavbarProps) {
  const pathname = usePathname();

  const badgeText = isDemoData
    ? 'Seed Snapshot'
    : latestStatus === 'partial'
      ? `Partial · ${formatRelativeTime(latestSyncAt)}`
      : latestStatus === 'failed'
        ? 'Sync Error'
        : `Live · ${formatRelativeTime(latestSyncAt)}`;

  const badgeStyle = isDemoData
    ? 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:border-amber-400/50'
    : latestStatus === 'failed'
      ? 'border-rose-500/35 bg-rose-500/10 text-rose-300 hover:border-rose-400/50'
      : latestStatus === 'partial'
        ? 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:border-amber-400/50'
        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/50 hover:bg-emerald-500/15';

  const dotColor = isDemoData
    ? 'bg-amber-400'
    : latestStatus === 'failed'
      ? 'bg-rose-400'
      : latestStatus === 'partial'
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/models" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center text-teal-800" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="currentColor" className="h-8 w-8"><path d="m2 23 8-14 5 8 4-6 11 12H2Zm9-3h12l-4-4-4 5-4-6-3 5h3Z"/></svg>
            </span>
            <span className="brand-copy"><span className="block text-lg font-bold text-zinc-100">FreeBench</span><span className="block text-[10px] text-zinc-400">Research Atlas for Free AI</span></span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {NAV_LINKS.map((item) => {
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${badgeStyle}`}
            title="View provider sync status and unmapped entity queue"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
            <span>{badgeText}</span>
          </Link>
          <Link href="/models" aria-label="Open model catalog" className="rounded-md p-2 text-zinc-400 hover:text-zinc-100"><Search className="h-4 w-4" /></Link>
        </div>
      </div>

      {/* Compact mobile nav */}
      <nav
        className="flex items-center gap-1 overflow-x-auto border-t border-zinc-900 px-4 py-1.5 lg:hidden"
        aria-label="Mobile"
      >
        {NAV_LINKS.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
                isActive ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
