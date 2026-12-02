import { isProviderObservationStale } from '@/lib/seo-providers';

const utcTime = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

export function ObservationTime({ timestamp }: { readonly timestamp?: string | null }) {
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return 'Unknown';
  return <time dateTime={timestamp}>{utcTime.format(new Date(timestamp))} UTC</time>;
}

export function CatalogObservation({
  timestamp,
  isDemoData,
}: {
  readonly timestamp?: string | null;
  readonly isDemoData: boolean;
}) {
  const isStale = timestamp && isProviderObservationStale(timestamp);
  return (
    <>
      <ObservationTime timestamp={timestamp} />
      {isStale && !isDemoData ? <span className="ml-2 text-amber-300">Stale</span> : null}
    </>
  );
}
