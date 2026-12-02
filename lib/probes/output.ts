import { z } from 'zod';

const MAX_PROBE_RESPONSE_BYTES = 64 * 1024;
const EVENT_SEPARATOR = /\r?\n\r?\n/;
const outputSchema = z.object({
  error: z.unknown().optional(),
  success: z.boolean().optional(),
  choices: z.array(z.object({
    delta: z.object({ content: z.string().nullish() }).optional(),
    message: z.object({ content: z.string().nullish() }).optional(),
    finish_reason: z.string().nullish(),
  })).optional(),
  candidates: z.array(z.object({
    content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })) }).optional(),
    finishReason: z.string().optional(),
  })).optional(),
  response: z.string().optional(),
  result: z.object({ response: z.string().optional() }).nullish(),
});

function parseOutput(payload: string): { readonly hasText: boolean; readonly finished: boolean } | null {
  if (payload === '[DONE]') return { hasText: false, finished: true };

  let body: unknown;
  try {
    body = JSON.parse(payload);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }

  const parsed = outputSchema.safeParse(body);
  if (!parsed.success) return null;
  const { choices, candidates, error, response, result, success } = parsed.data;
  if (error != null || success === false || choices?.some((choice) => choice.finish_reason === 'error')) {
    return null;
  }

  return {
    hasText: Boolean(response?.trim() || result?.response?.trim()
      || choices?.some((choice) => choice.delta?.content?.trim() || choice.message?.content?.trim())
      || candidates?.some((candidate) => candidate.content?.parts.some((part) => !part.thought && part.text?.trim()))),
    finished: Boolean(choices?.some((choice) => choice.finish_reason)
      || candidates?.some((candidate) => candidate.finishReason && candidate.finishReason !== 'FINISH_REASON_UNSPECIFIED')),
  };
}

function eventPayload(event: string): string {
  // SSE comment lines are keep-alives. Multiple data fields form one JSON payload.
  return event.split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n').trim();
}

type ProbeOutput = {
  readonly ok: boolean;
  readonly firstTextAt: number | null;
};

export async function readProbeOutput(response: Response): Promise<ProbeOutput> {
  const failed = { ok: false, firstTextAt: null };
  const mediaType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  const streaming = mediaType === 'text/event-stream';
  if ((!streaming && mediaType !== 'application/json') || !response.body) return failed;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let bytes = 0;
  let firstTextAt: number | null = null;
  let finished = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      bytes += value?.byteLength ?? 0;
      if (bytes > MAX_PROBE_RESPONSE_BYTES) return failed;
      buffer += decoder.decode(value, { stream: !done });

      if (streaming) {
        const events = buffer.split(EVENT_SEPARATOR);
        buffer = done ? '' : events.pop() ?? '';
        for (const event of events) {
          const payload = eventPayload(event);
          if (!payload) continue;
          const output = parseOutput(payload);
          if (!output) return failed;
          if (output.hasText) firstTextAt ??= Date.now();
          finished ||= output.finished;
        }
      }

      if (done) break;
    }

    if (streaming) return finished && firstTextAt !== null ? { ok: true, firstTextAt } : failed;
    // A valid JSON completion still proves reachability, but cannot establish first-token latency.
    return parseOutput(buffer)?.hasText ? { ok: true, firstTextAt: null } : failed;
  } finally {
    reader.releaseLock();
  }
}
