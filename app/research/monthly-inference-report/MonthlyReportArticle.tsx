import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { getProvidersConfig } from '@/lib/providers/types';
import {
  MONTHLY_REPORT_DESCRIPTION as description,
  MONTHLY_REPORT_PATH,
  MONTHLY_REPORT_TITLE as title,
  monthFormat,
  monthlyEditionPath,
  type MonthlyReport,
} from '@/lib/research/monthly-editions';
import { getSiteUrl } from '@/lib/site';

const observationFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

export function MonthlyReportArticle({ report, path, edition }: {
  readonly report: MonthlyReport | null;
  readonly path: string;
  readonly edition?: { readonly edition: string; readonly capturedOn: string };
}) {
  const providers = new Map(Object.entries(getProvidersConfig()));
  const origin = getSiteUrl();
  const month = report ? monthFormat.format(Date.parse(report.start)) : null;

  return (
    <article className="max-w-4xl space-y-6">
      {report ? (
        <JsonLd data={{
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: month ? `${title} for ${month}` : title,
          description,
          mainEntityOfPage: `${origin}${edition ? monthlyEditionPath(edition.edition) : path}`,
          author: { '@type': 'Organization', name: 'FreeBench', url: `${origin}/` },
        }} />
      ) : null}
      <header className="space-y-2">
        <Link className="text-sm text-emerald-300 hover:underline" href="/research">FreeBench research</Link>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">{title}{month ? ` for ${month}` : ''}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-zinc-300">
          This report records free-tier AI catalog changes and how much of the UTC calendar month
          FreeBench observed.
        </p>
        {edition ? (
          <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-zinc-400">
            <span>Snapshot recorded <time dateTime={edition.capturedOn}>{edition.capturedOn}</time></span>
            {path === MONTHLY_REPORT_PATH ? (
              <Link className="text-emerald-300 hover:underline" href={monthlyEditionPath(edition.edition)}>Permanent edition</Link>
            ) : (
              <Link className="text-emerald-300 hover:underline" href={MONTHLY_REPORT_PATH}>Latest monthly report</Link>
            )}
            <a className="text-emerald-300 hover:underline" href={`/api/v1/research/monthly/${edition.edition}`} download>Download edition data (JSON)</a>
          </p>
        ) : null}
      </header>

      {report ? (
        <section aria-labelledby="edition-results" className="space-y-3">
          <h2 id="edition-results" className="text-lg font-semibold text-zinc-50">Catalog changes and coverage</h2>
          <p className="text-sm leading-relaxed text-zinc-300">
            FreeBench recorded {report.eventTotals.model_added} listing additions, {report.eventTotals.model_dropped}{' '}
            removals, and {report.eventTotals.quota_changed} quota changes. At least one provider returned
            catalog data on {report.coveredDays} of {report.days} UTC days. Provider sync attempts finished
            with {report.syncTotals.success} successful, {report.syncTotals.partial} partial, and{' '}
            {report.syncTotals.failed} failed runs.
          </p>
          {report.latestObservation ? (
            <p className="text-sm text-zinc-400">
              Latest observation in the report:{' '}
              <time dateTime={report.latestObservation}>{observationFormat.format(Date.parse(report.latestObservation))}</time> UTC.
            </p>
          ) : null}
          {report.providerTotals.length ? (
            <div className="overflow-x-auto rounded-xl border border-zinc-800">
              <table className="w-full text-left text-sm text-zinc-300">
                <caption className="sr-only">Catalog change events by provider</caption>
                <thead className="bg-zinc-900 text-zinc-100">
                  <tr>
                    <th scope="col" className="p-3">Provider</th>
                    <th scope="col" className="p-3">Added</th>
                    <th scope="col" className="p-3">Removed</th>
                    <th scope="col" className="p-3">Quota changed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  {report.providerTotals.map(([slug, counts]) => {
                    const provider = providers.get(slug);
                    return (
                      <tr key={slug}>
                        <th scope="row" className="p-3 font-medium">
                          {provider ? (
                            <Link className="text-emerald-300 hover:underline" href={`/providers/${slug}`}>{provider.display_name}</Link>
                          ) : slug}
                        </th>
                        <td className="p-3">{counts.model_added}</td>
                        <td className="p-3">{counts.model_dropped}</td>
                        <td className="p-3">{counts.quota_changed}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="text-sm text-zinc-300">Verified catalog records for the last full month are currently unavailable.</p>
      )}

      <section aria-labelledby="edition-method" className="space-y-2 text-sm leading-relaxed text-zinc-300">
        <h2 id="edition-method" className="text-lg font-semibold text-zinc-50">Sources and limits</h2>
        <p>
          The report uses provider catalog sync logs and the{' '}
          <Link className="text-emerald-300 hover:underline" href="/changelog">FreeBench changelog</Link>.
          A listing is a provider and model pair, so one model can appear in multiple events. Coverage
          days indicate that a provider returned data at least once, with coverage varying by provider.
          Detection dates may lag changes upstream.
        </p>
        <p>
          For measured request outcomes, see the{' '}
          <Link className="text-emerald-300 hover:underline" href="/research/free-llm-availability">rolling endpoint probe dataset</Link>.
          Monthly catalog events describe advertised access. The probe dataset describes sampled requests
          and covers a shorter period.
        </p>
      </section>
    </article>
  );
}
