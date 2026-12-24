'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpenText, ChartNoAxesCombined, Cpu, FlaskConical, Mountain, Search, Waypoints } from 'lucide-react';
import { formatRelativeTime } from '@/lib/format';

interface NavbarProps {
  isDemoData: boolean;
  latestSyncAt: string | null;
  latestStatus: 'running' | 'success' | 'partial' | 'failed' | null;
}

const NAV_LINKS = [
  { href: '/models', label: 'Models', icon: Cpu },
  { href: '/providers', label: 'Providers', icon: Waypoints },
  { href: '/benchmarks', label: 'Benchmarks', icon: ChartNoAxesCombined },
  { href: '/research', label: 'Research', icon: FlaskConical },
  { href: '/guides', label: 'Guides', icon: BookOpenText },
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
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight" aria-label="FreeBench home">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Mountain className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-base text-zinc-50">FreeBench</span>
              <span className="block text-[10px] font-normal text-zinc-500">Research Atlas for Free AI</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-1.5 border-b-2 px-2.5 py-2.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'border-emerald-600 text-zinc-50'
                      : 'border-transparent text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <Link href="/models#model-search" aria-label="Search models" title="Search models" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-emerald-500/15 hover:text-emerald-400">
            <Search className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${badgeStyle}`}
            title="View provider sync status and unmapped entity queue"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
            <span>{badgeText}</span>
          </Link>
        </div>
      </div>

      {/* Compact mobile nav */}
      <nav
        className="flex items-center gap-1 overflow-x-auto border-t border-zinc-800 px-4 py-1.5 lg:hidden"
        aria-label="Mobile"
      >
        {NAV_LINKS.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
                isActive ? 'bg-emerald-500/15 text-emerald-400' : 'text-zinc-400 hover:text-zinc-100'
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
