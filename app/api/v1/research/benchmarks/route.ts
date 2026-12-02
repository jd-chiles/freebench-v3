import { getQualifiedBenchmarkCohort } from '@/lib/research/benchmark-cohort';

export async function GET() {
  const cohort = await getQualifiedBenchmarkCohort();
  if (!cohort) {
    return Response.json({ error: 'A qualified benchmark cohort is currently unavailable.' }, {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    });
  }

  return Response.json(cohort, {
    headers: {
      'Content-Disposition': `attachment; filename="freebench-fb-eval-${cohort.seed}.json"`,
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=600',
      'X-Robots-Tag': 'noindex',
    },
  });
}
