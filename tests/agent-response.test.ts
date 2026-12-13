import { describe, expect, it } from 'vitest';
import { checkAgentResponse } from '@/lib/proxy/agent-response';

const frame = (args: string, first = false) => 'data: ' + JSON.stringify({
  choices: [{ delta: { tool_calls: [{
    index: 0, ...(first ? { id: 'call_42', type: 'function' } : {}),
    function: { ...(first ? { name: 'lookup' } : {}), arguments: args },
  }] } }],
}) + '\r\n\r\n';

function splitStream(text: string) {
  const bytes = new TextEncoder().encode(text);
  let i = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (i === bytes.length) controller.close();
      else controller.enqueue(bytes.slice(i, ++i));
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
}

describe('agent stream validation', () => {
  it('replays fragmented Unicode arguments and trailing usage byte-for-byte', async () => {
    const text = ': keepalive\r\n\r\n' + frame('{"key":', true) + frame('"雪"}') +
      'data: {"choices":[{"finish_reason":"tool_calls"}]}\n\ndata: {"usage":{"total_tokens":42}}\n\ndata: [DONE]\n\n';
    const response = await checkAgentResponse(splitStream(text), true);
    expect(await response.text()).toBe(text);
  });

  it('rejects a truncated tool call before returning any bytes', async () => {
    const stream = splitStream(frame('{"key":', true) + 'data: [DONE]\n\n');
    await expect(checkAgentResponse(stream, true)).rejects.toThrow('Unusable upstream');
  });

  it('returns text immediately without waiting for the stream to finish', async () => {
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n'));
      },
      cancel() { cancelled = true; },
    });
    const response = await checkAgentResponse(new Response(stream, {
      headers: { 'content-type': 'text/event-stream' },
    }), true);
    await response.body?.cancel();
    expect(cancelled).toBe(true);
  });
});
