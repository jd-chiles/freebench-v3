'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

const PORTFOLIO_PATHS = ['/models', '/providers', '/benchmarks', '/research', '/guides'];

export function PortfolioTheme() {
  const pathname = usePathname();
  const active = PORTFOLIO_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  useEffect(() => {
    document.body.classList.toggle('portfolio-theme', active);
    return () => document.body.classList.remove('portfolio-theme');
  }, [active]);

  return null;
}
