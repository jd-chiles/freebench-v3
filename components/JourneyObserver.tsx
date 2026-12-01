'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { recordJourney } from '@/lib/analytics/journey';
import { getProvidersConfig } from '@/lib/providers/types';

export function JourneyObserver() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    const entity = document.querySelector<HTMLElement>('main h1[data-journey-entity]')?.dataset.journeyEntity;
    recordJourney({ action: 'view', entity }, pathname);
  }, [pathname]);
  useEffect(() => {
    function onHandoff(event: MouseEvent) {
      if (event.button > 1 || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[data-journey-provider], a[href^="/go/"]');
      const provider = link?.dataset.journeyProvider ?? link?.getAttribute('href')?.slice(4);
      if (provider && Object.hasOwn(getProvidersConfig(), provider)) {
        recordJourney({ action: 'provider_handoff', provider });
      }
    }
    document.addEventListener('click', onHandoff, true);
    document.addEventListener('auxclick', onHandoff, true);
    return () => {
      document.removeEventListener('click', onHandoff, true);
      document.removeEventListener('auxclick', onHandoff, true);
    };
  }, []);
  return null;
}
