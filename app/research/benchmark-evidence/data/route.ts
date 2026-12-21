import snapshot from '@/docs/sdd/features/benchmark-evidence-shadow-sprint-2/shadow-run.json';

export function GET(): Response {
  return Response.json(snapshot, {
    headers: {
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      'Content-Disposition': 'attachment; filename="freebench-livebench2-20261216-evidence.json"',
    },
  });
}
