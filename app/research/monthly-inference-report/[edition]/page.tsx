import { notFound } from 'next/navigation';
import {
  getMonthlyEdition, getMonthlyEditions, MONTHLY_REPORT_DESCRIPTION,
  MONTHLY_REPORT_TITLE, monthFormat, monthlyEditionPath, toMonthlyReport,
} from '@/lib/research/monthly-editions';
import { pageMetadata } from '@/lib/seo';
import { MonthlyReportArticle } from '../MonthlyReportArticle';

type EditionPageProps = { readonly params: Promise<{ readonly edition: string }> };

export function generateStaticParams() {
  return getMonthlyEditions().map(({ edition }) => ({ edition }));
}

export async function generateMetadata({ params }: EditionPageProps) {
  const { edition: month } = await params;
  const edition = getMonthlyEdition(month);
  if (!edition) notFound();
  const title = `${MONTHLY_REPORT_TITLE} for ${monthFormat.format(Date.parse(edition.start))}`;
  return pageMetadata(monthlyEditionPath(month), title, MONTHLY_REPORT_DESCRIPTION);
}

export default async function ArchivedReportPage({ params }: EditionPageProps) {
  const { edition: month } = await params;
  const edition = getMonthlyEdition(month);
  if (!edition) notFound();
  return <MonthlyReportArticle report={toMonthlyReport(edition)} path={monthlyEditionPath(month)} edition={edition} />;
}
