import { getProbeResearch } from '@/lib/research/observations';

export async function GET() {
  const observations = await getProbeResearch();
  if (!observations) {
    return Response.json({ error: 'Endpoint probe records are currently unavailable.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    });
  }

  return Response.json(observations, {
    headers: {
      'Content-Disposition': 'attachment; filename="freebench-endpoint-probes.json"',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=600',
      'X-Robots-Tag': 'noindex',
    },
  });
}
