import editions from '@/data/monthly-inference-editions.json';
import type { summarizeMonthlyObservations } from '@/lib/research/summary';

export const MONTHLY_REPORT_PATH = '/research/monthly-inference-report';
export const MONTHLY_REPORT_TITLE = 'State of Free AI Inference';
export const MONTHLY_REPORT_DESCRIPTION = 'A monthly report on FreeBench catalog changes, provider quota updates, and the coverage behind the observations.';
export const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export type MonthlyReport = ReturnType<typeof summarizeMonthlyObservations> & {
  readonly start: string;
  readonly end: string;
  readonly days: number;
};

export function monthlyEditionPath(edition: string) {
  return `${MONTHLY_REPORT_PATH}/${edition}`;
}

export function getMonthlyEditions() {
  return [...editions].sort((left, right) => right.edition.localeCompare(left.edition));
}

export function getMonthlyEdition(edition: string) {
  return editions.find((entry) => entry.edition === edition);
}

export function toMonthlyReport(edition: (typeof editions)[number]): MonthlyReport {
  const { start, end, days, latestObservation, coveredDays, syncTotals, eventTotals, providers } = edition;
  return {
    start, end, days, latestObservation, coveredDays, syncTotals, eventTotals,
    providerTotals: providers.map(({ provider, ...counts }) => [provider, counts]),
  };
}
