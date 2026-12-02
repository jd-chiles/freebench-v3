import { getLatestMonthlyReport } from '@/lib/research/observations';
import {
  getMonthlyEdition, getMonthlyEditions, MONTHLY_REPORT_DESCRIPTION, MONTHLY_REPORT_PATH,
  MONTHLY_REPORT_TITLE, monthFormat, monthlyEditionPath, toMonthlyReport,
} from '@/lib/research/monthly-editions';
import { pageMetadata } from '@/lib/seo';
import { MonthlyReportArticle } from './MonthlyReportArticle';

export const revalidate = 3600;

async function getLatestEditionView() {
  const live = await getLatestMonthlyReport();
  const edition = live ? getMonthlyEdition(live.start.slice(0, 7)) : getMonthlyEditions()[0];
  return { edition, report: edition ? toMonthlyReport(edition) : live };
}

export async function generateMetadata() {
  const { edition, report } = await getLatestEditionView();
  const title = report ? `${MONTHLY_REPORT_TITLE} for ${monthFormat.format(Date.parse(report.start))}` : MONTHLY_REPORT_TITLE;
  const canonical = edition ? monthlyEditionPath(edition.edition) : MONTHLY_REPORT_PATH;
  const metadata = pageMetadata(canonical, title, MONTHLY_REPORT_DESCRIPTION);
  return report ? metadata : { ...metadata, robots: { index: false, follow: true } };
}

export default async function MonthlyInferenceReportPage() {
  const { edition, report } = await getLatestEditionView();
  return <MonthlyReportArticle report={report} path={MONTHLY_REPORT_PATH} edition={edition} />;
}
