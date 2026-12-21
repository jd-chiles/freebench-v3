import snapshot from '@/docs/sdd/features/benchmark-source-expansion-sprint-4/bfcl-run.json';

export function GET(): Response {
  return Response.json(snapshot, {
    headers: {
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      'Content-Disposition': 'attachment; filename="freebench-bfcl-v4-20260412-evidence.json"',
    },
  });
}
