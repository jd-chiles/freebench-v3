import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeEndpoint, selectStalestProbeTargets, type ProbeTarget } from '@/lib/probes/canary';

const target: ProbeTarget = {
  provider_slug: 'openrouter',
  provider_model_id: 'example/model:free',
  last_probe_at: null,
};
const env = { OPENROUTER_API_KEY: 'fixture-key' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Endpoint probe evidence', () => {
  it.each([
    ['empty stream', '', 'text/event-stream'],
    ['metadata only', 'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\ndata: [DONE]\n\n', 'text/event-stream'],
    ['interstitial', '<html>Service temporarily unavailable</html>', 'text/html'],
    ['interrupted stream', 'data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: {"error":{"code":503}}\n\n', 'text/event-stream'],
    ['incomplete stream', 'data: {"choices":[{"delta":{"content":"OK"}}]}\n\n', 'text/event-stream'],
  ])('rejects HTTP 200 responses with %s', async (_name, body, contentType) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { headers: { 'Content-Type': contentType } })));

    const result = await probeEndpoint(target, env);

    expect(result).toMatchObject({ ok: false, http_status: 200, ttft_ms: null, tokens_per_sec: null });
  });

  it('accepts a non-streamed chat response without claiming first-text latency', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ choices: [{ message: { content: 'OK' } }] })));

    const result = await probeEndpoint(target, env);

    expect(result).toMatchObject({ ok: true, http_status: 200, ttft_ms: null, tokens_per_sec: null });
  });

  it('reads text from native Gemini streaming events without placing the API key in the URL', async () => {
    const fetchMock = vi.fn(async (_input: string, _init: RequestInit) => new Response(
      'data: {"candidates":[{"content":{"parts":[{"text":"OK"}]},"finishReason":"STOP"}]}\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    const result = await probeEndpoint(
      { provider_slug: 'google', provider_model_id: 'gemini-2.5-flash', last_probe_at: null },
      { GOOGLE_AI_API_KEY: 'fixture-key' },
    );

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).not.toContain('fixture-key');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('fixture-key');
    expect(result).toMatchObject({ ok: true, http_status: 200 });
    expect(result.ttft_ms).toBeGreaterThan(0);
  });

  it('records a rejected request without mirroring an upstream error body into public probe history', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Unexpected credential fixture-key', { status: 429 })));

    const result = await probeEndpoint(target, env);

    expect(result).toMatchObject({ ok: false, http_status: 429, error_message: 'HTTP 429' });
  });

  it('times generated text across chunks, omitting an unsupported throughput estimate', async () => {
    let time = 100;
    vi.spyOn(Date, 'now').mockImplementation(() => time);
    const encoder = new TextEncoder();
    const chunks = [
      { time: 110, content: ': PROCESSING\r\n\r\ndata: {"choices":[{"delta":{"role":"assistant"}}]}\r\n\r\n' },
      { time: 115, content: 'data: {"choices":[{"delta":{"con' },
      { time: 140, content: 'tent":"OK"}}]}\r\n\r\n' },
      { time: 160, content: 'data: [DONE]\r\n\r\n' },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks.shift();
        if (!chunk) {
          controller.close();
          return;
        }
        time = chunk.time;
        controller.enqueue(encoder.encode(chunk.content));
      },
    }, { highWaterMark: 0 }), { headers: { 'Content-Type': 'text/event-stream' } })));

    const result = await probeEndpoint(target, env);

    expect(result).toMatchObject({ ok: true, http_status: 200, ttft_ms: 40, tokens_per_sec: null });
  });

  it('prioritizes unprobed endpoints across providers before refreshing stalest probed ones', () => {
    const targets: ProbeTarget[] = [
      { provider_slug: 'openrouter', provider_model_id: 'old-or', last_probe_at: '2026-11-01T00:00:00Z' },
      { provider_slug: 'openrouter', provider_model_id: 'new-or', last_probe_at: null },
      { provider_slug: 'groq', provider_model_id: 'old-groq', last_probe_at: '2026-11-02T00:00:00Z' },
      { provider_slug: 'groq', provider_model_id: 'new-groq', last_probe_at: null },
    ];

    const selected = selectStalestProbeTargets(targets, 3, {
      OPENROUTER_API_KEY: 'or-key',
      GROQ_API_KEY: 'groq-key',
    });

    expect(selected.map((t) => t.provider_model_id)).toEqual(['new-or', 'new-groq', 'old-or']);
  });
});
