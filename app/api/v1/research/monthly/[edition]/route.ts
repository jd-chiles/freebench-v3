import { getMonthlyEdition } from '@/lib/research/monthly-editions';

export async function GET(_request: Request, context: { readonly params: Promise<{ readonly edition: string }> }) {
  const { edition: month } = await context.params;
  const edition = getMonthlyEdition(month);
  if (!edition) {
    return Response.json({ error: 'Monthly edition not found' }, {
      status: 404,
      headers: { 'X-Robots-Tag': 'noindex' },
    });
  }
  return Response.json(edition, {
    headers: {
      'Content-Disposition': `attachment; filename="freebench-inference-${edition.edition}.json"`,
      'X-Robots-Tag': 'noindex',
    },
  });
}
