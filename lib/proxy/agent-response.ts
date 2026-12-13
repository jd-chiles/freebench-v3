function invalid(): never {
  // Never include upstream content or tool arguments in failure logs.
  throw new Error('Unusable upstream agent completion');
}

function validCall(call: unknown): boolean {
  if (!call || typeof call !== 'object') return false;
  const { id, function: fn } = call as { id?: string; function?: { name?: string; arguments?: string } };
  if (typeof id !== 'string' || !id || typeof fn?.name !== 'string' || !fn.name ||
      typeof fn.arguments !== 'string') return false;
  try {
    const args = JSON.parse(fn.arguments);
    return args !== null && typeof args === 'object' && !Array.isArray(args);
  } catch {
    return false;
  }
}

type PartialCall = { id: string; function: { name: string; arguments: string } };

function checkEvent(event: string, calls: Map<number, PartialCall>): boolean {
  const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trimStart()).join('\n').trim();
  if (!data) return false;
  if (data === '[DONE]') return completeCalls(calls);
  let chunk;
  try { chunk = JSON.parse(data); } catch { return invalid(); }
  if (!chunk || chunk.error) return invalid();
  const choice = chunk.choices?.[0];
  const delta = choice?.delta;
  if (delta?.tool_calls != null) {
    if (!Array.isArray(delta.tool_calls)) return invalid();
    for (const part of delta.tool_calls) {
      const index = part?.index ?? 0;
      if (!Number.isInteger(index) || index < 0) return invalid();
      const call = calls.get(index) ?? { id: '', function: { name: '', arguments: '' } };
      if (part?.id) call.id = part.id;
      call.function.name += part?.function?.name ?? '';
      call.function.arguments += part?.function?.arguments ?? '';
      calls.set(index, call);
    }
  }
  if (delta?.refusal || (!calls.size && typeof delta?.content === 'string' && delta.content.trim())) return true;
  if (choice?.finish_reason) return completeCalls(calls);
  return false;
}

function completeCalls(calls: Map<number, PartialCall>): boolean {
  if (!calls.size || !Array.from(calls.values()).every(validCall)) return invalid();
  return true;
}

async function checkStream(response: Response): Promise<Response> {
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    await response.body?.cancel();
    return invalid();
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const prefix: Uint8Array[] = [];
  const calls = new Map<number, PartialCall>();
  let pending = '';
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return invalid();
      prefix.push(value);
      bytes += value.byteLength;
      const events = (pending + decoder.decode(value, { stream: true })).split(/\r?\n\r?\n/);
      pending = events.pop() ?? '';
      if (events.some(event => checkEvent(event, calls))) break;
      if (bytes > 256 * 1024 || prefix.length > 4096) return invalid();
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  }

  // Replay the original wire bytes, including role and reasoning frames, exactly once.
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of prefix) controller.enqueue(chunk);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: reason => reader.cancel(reason),
  }), { headers: response.headers });
}

export async function checkAgentResponse(response: Response, stream: boolean): Promise<Response> {
  if (stream) return checkStream(response);
  const text = await response.text();
  let result;
  try { result = JSON.parse(text); } catch { return invalid(); }
  const message = result?.choices?.[0]?.message;
  if (!message || result.error) return invalid();
  const calls = message.tool_calls;
  if (calls != null && (!Array.isArray(calls) || !calls.every(validCall))) return invalid();
  if (!calls?.length && !message.refusal && !message.content?.trim?.()) return invalid();
  return new Response(text, { headers: response.headers });
}
