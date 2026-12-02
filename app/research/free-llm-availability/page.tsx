import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { getProvidersConfig } from '@/lib/providers/types';
import { AVAILABILITY_DATA_PATH, AVAILABILITY_PAGE_PATH, getProbeResearch } from '@/lib/research/observations';
import { pageMetadata } from '@/lib/seo';
import { getSiteUrl } from '@/lib/site';

export const revalidate = 3600;

const description = 'Review observed free LLM API request success and HTTP 429s by provider. Download the raw rotating endpoint probe samples and check how FreeBench collected them.';

export const metadata = pageMetadata(AVAILABILITY_PAGE_PATH, 'Free LLM API Availability and Probe Data', description);

const utcTime = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
});

export default async function AvailabilityResearchPage() {
  const observations = await getProbeResearch();
  const providers = new Map(Object.entries(getProvidersConfig()));
  const origin = getSiteUrl();

  return (
    <article className="max-w-5xl space-y-6">
      {observations && observations.sampleCount > 0 ? (
        <JsonLd data={{
          '@context': 'https://schema.org',
          '@type': 'Dataset',
          name: 'FreeBench free LLM API endpoint probes',
          description,
          url: `${origin}${AVAILABILITY_PAGE_PATH}`,
          version: String(observations.schemaVersion),
          creator: { '@type': 'Organization', name: 'FreeBench', url: `${origin}/` },
          temporalCoverage: `${observations.period.start}/${observations.period.end}`,
          distribution: {
            '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${origin}${AVAILABILITY_DATA_PATH}`,
          },
        }} />
      ) : null}
      <header className="space-y-2">
        <Link className="text-sm text-emerald-300 hover:underline" href="/research">FreeBench research</Link>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">Free LLM API Availability</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          A successful FreeBench probe means that a particular provider and model endpoint returned
          the expected response to a short test request at the recorded time. Availability and quota
          can differ by account, routing, and request size.
        </p>
      </header>

      <section aria-labelledby="probe-samples" className="space-y-3">
        <h2 id="probe-samples" className="text-lg font-semibold text-zinc-50">Endpoint probes in the past seven days</h2>
        {observations ? (
          <>
            <p className="text-sm text-zinc-300">
              Window from <time dateTime={observations.period.start}>{utcTime.format(Date.parse(observations.period.start))}</time>{' '}
              to <time dateTime={observations.period.end}>{utcTime.format(Date.parse(observations.period.end))}</time> UTC.
              {' '}{observations.sampleCount.toLocaleString('en-US')} recorded samples.
            </p>
            {observations.sampleCount > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-sm text-zinc-300">
                  <caption className="sr-only">Recorded probe results by provider</caption>
                  <thead className="bg-zinc-900 text-zinc-100">
                    <tr>
                      <th scope="col" className="p-3">Provider</th>
                      <th scope="col" className="p-3">Endpoints</th>
                      <th scope="col" className="p-3">Successes / samples</th>
                      <th scope="col" className="p-3">HTTP 429s</th>
                      <th scope="col" className="p-3">Last probe (UTC)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {observations.providers.map((row) => {
                      const provider = providers.get(row.provider);
                      return (
                        <tr key={row.provider}>
                          <th scope="row" className="p-3 font-medium">
                            {provider ? (
                              <Link className="text-emerald-300 hover:underline" href={`/providers/${row.provider}`}>{provider.display_name}</Link>
                            ) : row.provider}
                          </th>
                          <td className="p-3">{row.endpoints}</td>
                          <td className="p-3">{row.successes} / {row.samples}</td>
                          <td className="p-3">{row.rateLimits}</td>
                          <td className="p-3"><time dateTime={row.lastObservedAt}>{utcTime.format(Date.parse(row.lastObservedAt))}</time></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-sm text-zinc-300">There are no measured samples in this window.</p>}
            <a href={AVAILABILITY_DATA_PATH} download className="inline-block text-sm font-medium text-emerald-300 hover:underline">
              Download endpoint probe samples (JSON)
            </a>
          </>
        ) : (
          <p className="text-sm text-zinc-300">Probe records are currently unavailable. The monitoring method is documented below.</p>
        )}
      </section>

      <section aria-labelledby="probe-method" className="space-y-2 text-sm leading-relaxed text-zinc-300">
        <h2 id="probe-method" className="text-lg font-semibold text-zinc-50">How FreeBench measures availability</h2>
        <p>
          The scheduled sync rotates among eligible listed endpoints, prioritizing those with the oldest
          observations. The dataset excludes FreeBench credential or billing failures such as HTTP 401,
          402, and 403. Limit fields come from the response headers on that request and can differ
          from the provider&apos;s advertised tier. The download documents the timing method and flags
          legacy estimates. Null fields indicate unavailable or omitted measurements.
        </p>
        <p>
          The denominators are observed requests. Differences in coverage and request timing limit
          comparisons across providers. FreeBench retains around seven days of raw probes. The{' '}
          <Link className="text-emerald-300 hover:underline" href="/research/monthly-inference-report">monthly inference report</Link>{' '}
          covers catalog changes over a longer window.
        </p>
        <a className="text-emerald-300 hover:underline" href="https://github.com/jd-chiles/freebench-v3/blob/main/lib/probes/canary.ts">Read the canary probe source code</a>
      </section>
    </article>
  );
}
