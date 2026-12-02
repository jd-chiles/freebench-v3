import { NextResponse } from 'next/server';
import {
  CORS_HEADERS,
  selectBestRoute,
  selectDynamicRoute,
  type DynamicRouteRequestBody,
} from '@/lib/api/router';
import { getLeaderboardData } from '@/lib/data/queries';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * GET /api/v1/route — Backwards-compatible query-based route selection, now backed by
 * Gen 2 dead-model pruning (<1% eliminated), multi-factor scoring, and diverse cascades.
 */
export async function GET(request: Request) {
  const { models } = await getLeaderboardData();
  const params = new URL(request.url).searchParams;
  const selection = selectBestRoute(models, params);

  if (!selection.recommended) {
    return NextResponse.json(
      { error: 'No healthy free model matches your routing constraints', ...selection },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  return NextResponse.json(selection, {
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=120',
    },
  });
}

/**
 * POST /api/v1/route — Gen 2 prompt-aware dynamic routing endpoint.
 * Accepts `{ messages, tools, response_format, strategy, providers, ... }` and returns
 * the optimal real-time model + provider-/family-diverse cascade plan for that exact prompt.
 */
export async function POST(request: Request) {
  let body: DynamicRouteRequestBody;
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: 'Request body must be a JSON object' },
        { status: 400, headers: CORS_HEADERS }
      );
    }
    body = parsed as DynamicRouteRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: "'messages' must be a non-empty array" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const { models } = await getLeaderboardData();
  const selection = selectDynamicRoute(models, body);

  if (!selection.recommended) {
    return NextResponse.json(
      {
        error: 'No healthy free model matches your prompt requirements and reliability floor',
        ...selection,
      },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  return NextResponse.json(selection, {
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'no-store',
    },
  });
}
