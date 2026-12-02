import type { ServerResponse } from 'node:http';

type JsonRecord = Record<string, unknown>;

interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function extractTextFromAnthropicSystem(system: unknown): string | null {
  if (typeof system === 'string') {
    const trimmed = system.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (!Array.isArray(system)) return null;

  const parts: string[] = [];
  for (const item of system) {
    const block = asRecord(item);
    if (block?.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text);
    }
  }
  const joined = parts.join('\n').trim();
  return joined.length > 0 ? joined : null;
}

function stringifyToolResultContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    const texts: string[] = [];
    for (const part of content) {
      const block = asRecord(part);
      if (block?.type === 'text' && typeof block.text === 'string') {
        texts.push(block.text);
      } else {
        texts.push(JSON.stringify(part));
      }
    }
    return texts.join('\n');
  }
  return content === undefined || content === null ? '' : JSON.stringify(content);
}

function convertToolChoice(toolChoice: unknown): unknown {
  const obj = asRecord(toolChoice);
  if (!obj || typeof obj.type !== 'string') return undefined;
  if (obj.type === 'auto') return 'auto';
  if (obj.type === 'any') return 'required';
  if (obj.type === 'none') return 'none';
  if (obj.type === 'tool' && typeof obj.name === 'string') {
    return { type: 'function', function: { name: obj.name } };
  }
  return undefined;
}

function safeJsonParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return asRecord(parsed) ?? {};
  } catch {
    return {};
  }
}

function mapFinishReasonToAnthropic(reason: unknown): 'tool_use' | 'max_tokens' | 'end_turn' {
  if (reason === 'tool_calls') return 'tool_use';
  if (reason === 'length') return 'max_tokens';
  return 'end_turn';
}

function writeSseEvent(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * Translates an Anthropic `/v1/messages` request payload into an OpenAI-compatible
 * `/v1/chat/completions` request payload.
 */
export function anthropicToOpenAiRequest(body: Record<string, unknown>): Record<string, unknown> {
  const outMessages: Array<Record<string, unknown>> = [];

  const systemText = extractTextFromAnthropicSystem(body.system);
  if (systemText) {
    outMessages.push({ role: 'system', content: systemText });
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  for (const item of rawMessages) {
    const msg = asRecord(item);
    if (!msg || typeof msg.role !== 'string') continue;

    if (msg.role === 'user') {
      if (typeof msg.content === 'string') {
        outMessages.push({ role: 'user', content: msg.content });
        continue;
      }
      if (!Array.isArray(msg.content)) continue;

      const userTexts: string[] = [];
      const imageParts: Array<{ type: 'image_url'; image_url: { url: string } }> = [];
      for (const rawBlock of msg.content) {
        const block = asRecord(rawBlock);
        if (!block) continue;
        if (block.type === 'tool_result') {
          const toolCallId =
            typeof block.tool_use_id === 'string' ? block.tool_use_id : 'tool_call';
          outMessages.push({
            role: 'tool',
            tool_call_id: toolCallId,
            content: stringifyToolResultContent(block.content),
          });
        } else if (block.type === 'text' && typeof block.text === 'string') {
          userTexts.push(block.text);
        } else if (block.type === 'image') {
          const src = asRecord(block.source);
          if (src?.type === 'base64' && typeof src.data === 'string') {
            const mediaType =
              typeof src.media_type === 'string' && src.media_type ? src.media_type : 'image/png';
            imageParts.push({
              type: 'image_url',
              image_url: { url: `data:${mediaType};base64,${src.data}` },
            });
          } else if (src?.type === 'url' && typeof src.url === 'string') {
            imageParts.push({
              type: 'image_url',
              image_url: { url: src.url },
            });
          }
        }
      }
      if (imageParts.length > 0) {
        const contentParts: Array<Record<string, unknown>> = [];
        if (userTexts.length > 0) {
          contentParts.push({ type: 'text', text: userTexts.join('\n') });
        }
        contentParts.push(...imageParts);
        outMessages.push({ role: 'user', content: contentParts });
      } else if (userTexts.length > 0) {
        outMessages.push({ role: 'user', content: userTexts.join('\n') });
      }
      continue;
    }

    if (msg.role === 'assistant') {
      if (typeof msg.content === 'string') {
        outMessages.push({ role: 'assistant', content: msg.content });
        continue;
      }
      if (!Array.isArray(msg.content)) continue;

      const assistantTexts: string[] = [];
      const toolCalls: OpenAiToolCall[] = [];
      for (const rawBlock of msg.content) {
        const block = asRecord(rawBlock);
        if (!block) continue;
        if (block.type === 'text' && typeof block.text === 'string') {
          assistantTexts.push(block.text);
        } else if (block.type === 'tool_use' && typeof block.name === 'string') {
          toolCalls.push({
            id: typeof block.id === 'string' ? block.id : `call_${toolCalls.length + 1}`,
            type: 'function',
            function: {
              name: block.name,
              arguments: JSON.stringify(block.input ?? {}),
            },
          });
        }
      }

      if (assistantTexts.length === 0 && toolCalls.length === 0) {
        continue;
      }

      const entry: Record<string, unknown> = {
        role: 'assistant',
        content: assistantTexts.length > 0 ? assistantTexts.join('\n') : null,
      };
      if (toolCalls.length > 0) {
        entry.tool_calls = toolCalls;
      }
      outMessages.push(entry);
    }
  }

  const out: Record<string, unknown> = {
    model: typeof body.model === 'string' && body.model.trim() ? body.model : 'freebench/auto',
    messages: outMessages,
  };

  if (typeof body.max_tokens === 'number' && Number.isFinite(body.max_tokens)) {
    out.max_tokens = body.max_tokens;
  }
  if (typeof body.temperature === 'number' && Number.isFinite(body.temperature)) {
    out.temperature = body.temperature;
  }
  if (typeof body.top_p === 'number' && Number.isFinite(body.top_p)) {
    out.top_p = body.top_p;
  }
  if (Array.isArray(body.stop_sequences) && body.stop_sequences.length > 0) {
    out.stop = body.stop_sequences;
  }
  if (typeof body.stream === 'boolean') {
    out.stream = body.stream;
    if (body.stream === true) {
      out.stream_options = { include_usage: true };
    }
  }

  if (Array.isArray(body.tools) && body.tools.length > 0) {
    const mappedTools: Array<Record<string, unknown>> = [];
    for (const rawTool of body.tools) {
      const tool = asRecord(rawTool);
      if (!tool || typeof tool.name !== 'string') continue;
      mappedTools.push({
        type: 'function',
        function: {
          name: tool.name,
          ...(typeof tool.description === 'string' ? { description: tool.description } : {}),
          parameters: asRecord(tool.input_schema) ?? { type: 'object', properties: {} },
        },
      });
    }
    if (mappedTools.length > 0) {
      out.tools = mappedTools;
    }
  }

  const mappedToolChoice = convertToolChoice(body.tool_choice);
  if (mappedToolChoice !== undefined) {
    out.tool_choice = mappedToolChoice;
  }

  return out;
}

/**
 * Translates an OpenAI `/v1/chat/completions` JSON response into an Anthropic
 * `/v1/messages` response payload.
 */
export function openAiToAnthropicResponse(
  openAiJson: Record<string, unknown>,
  requestedModel: string
): Record<string, unknown> {
  const choices = Array.isArray(openAiJson.choices) ? openAiJson.choices : [];
  const firstChoice = asRecord(choices[0]);
  const message = asRecord(firstChoice?.message);

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (typeof message?.content === 'string' && message.content.length > 0) {
    contentBlocks.push({ type: 'text', text: message.content });
  }

  const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  for (const rawCall of toolCalls) {
    const call = asRecord(rawCall);
    const fn = asRecord(call?.function);
    if (!fn || typeof fn.name !== 'string') continue;
    const argsRaw = typeof fn.arguments === 'string' ? fn.arguments : '{}';
    contentBlocks.push({
      type: 'tool_use',
      id: typeof call?.id === 'string' ? call.id : `toolu_${contentBlocks.length + 1}`,
      name: fn.name,
      input: safeJsonParse(argsRaw),
    });
  }

  if (contentBlocks.length === 0) {
    const fallbackReasoning =
      typeof message?.reasoning_content === 'string' && message.reasoning_content.trim()
        ? message.reasoning_content
        : typeof message?.reasoning === 'string' && message.reasoning.trim()
          ? message.reasoning
          : null;
    if (fallbackReasoning) {
      contentBlocks.push({ type: 'text', text: fallbackReasoning });
    }
  }

  const usage = asRecord(openAiJson.usage);
  const inputTokens =
    typeof usage?.prompt_tokens === 'number' && Number.isFinite(usage.prompt_tokens)
      ? usage.prompt_tokens
      : 0;
  const outputTokens =
    typeof usage?.completion_tokens === 'number' && Number.isFinite(usage.completion_tokens)
      ? usage.completion_tokens
      : 0;

  return {
    id: typeof openAiJson.id === 'string' ? openAiJson.id : `msg_${Date.now()}`,
    type: 'message',
    role: 'assistant',
    model: requestedModel,
    content: contentBlocks,
    stop_reason: mapFinishReasonToAnthropic(firstChoice?.finish_reason),
    stop_sequence: null,
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
    },
  };
}

/**
 * Pipes an upstream OpenAI SSE `/chat/completions` stream to a downstream HTTP response
 * formatted as Anthropic `/v1/messages` SSE events.
 */
export async function pipeOpenAiStreamAsAnthropicSse(
  upstreamBody: ReadableStream<Uint8Array>,
  res: ServerResponse,
  requestedModel: string,
  onUsage?: (usage: { promptTokens: number; completionTokens: number }) => void,
  options?: { signal?: AbortSignal; idleTimeoutMs?: number }
): Promise<void> {
  const reader = upstreamBody.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let started = false;
  let nextBlockIndex = 0;
  let openBlockType: 'thinking' | 'text' | 'tool_use' | null = null;
  let openBlockIndex = -1;
  let openToolIndex: number | null = null;
  const toolBlocksByIndex = new Map<number, number>();
  let stopReason: 'tool_use' | 'max_tokens' | 'end_turn' = 'end_turn';
  let inputTokens = 0;
  let outputTokens = 0;
  const idleTimeoutMs = options?.idleTimeoutMs ?? 30_000;
  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  options?.signal?.addEventListener('abort', onAbort, { once: true });

  const ensureMessageStart = (id?: string) => {
    if (started) return;
    started = true;
    writeSseEvent(res, 'message_start', {
      type: 'message_start',
      message: {
        id: id ?? `msg_${Date.now()}`,
        type: 'message',
        role: 'assistant',
        model: requestedModel,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    });
  };

  const closeOpenBlock = () => {
    if (openBlockType === null || openBlockIndex < 0) return;
    writeSseEvent(res, 'content_block_stop', {
      type: 'content_block_stop',
      index: openBlockIndex,
    });
    openBlockType = null;
    openBlockIndex = -1;
    openToolIndex = null;
  };

  const handlePayload = (payload: JsonRecord) => {
    ensureMessageStart(typeof payload.id === 'string' ? payload.id : undefined);

    const usage = asRecord(payload.usage);
    if (usage) {
      if (typeof usage.prompt_tokens === 'number' && Number.isFinite(usage.prompt_tokens)) {
        inputTokens = usage.prompt_tokens;
      }
      if (typeof usage.completion_tokens === 'number' && Number.isFinite(usage.completion_tokens)) {
        outputTokens = usage.completion_tokens;
      }
    }

    const choices = Array.isArray(payload.choices) ? payload.choices : [];
    const choice = asRecord(choices[0]);
    if (!choice) return;

    if (choice.finish_reason !== undefined && choice.finish_reason !== null) {
      stopReason = mapFinishReasonToAnthropic(choice.finish_reason);
    }

    const delta = asRecord(choice.delta);
    if (!delta) return;

    const reasoningDelta =
      typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0
        ? delta.reasoning_content
        : typeof delta.reasoning === 'string' && delta.reasoning.length > 0
          ? delta.reasoning
          : null;

    if (reasoningDelta) {
      if (openBlockType !== 'thinking') {
        closeOpenBlock();
        openBlockIndex = nextBlockIndex++;
        openBlockType = 'thinking';
        writeSseEvent(res, 'content_block_start', {
          type: 'content_block_start',
          index: openBlockIndex,
          content_block: { type: 'thinking', thinking: '' },
        });
      }
      writeSseEvent(res, 'content_block_delta', {
        type: 'content_block_delta',
        index: openBlockIndex,
        delta: { type: 'thinking_delta', thinking: reasoningDelta },
      });
    }

    if (typeof delta.content === 'string' && delta.content.length > 0) {
      if (openBlockType !== 'text') {
        closeOpenBlock();
        openBlockIndex = nextBlockIndex++;
        openBlockType = 'text';
        writeSseEvent(res, 'content_block_start', {
          type: 'content_block_start',
          index: openBlockIndex,
          content_block: { type: 'text', text: '' },
        });
      }
      writeSseEvent(res, 'content_block_delta', {
        type: 'content_block_delta',
        index: openBlockIndex,
        delta: { type: 'text_delta', text: delta.content },
      });
    }

    const toolCalls = Array.isArray(delta.tool_calls) ? delta.tool_calls : [];
    for (const rawTc of toolCalls) {
      const tc = asRecord(rawTc);
      if (!tc) continue;
      const tcIdx = typeof tc.index === 'number' ? tc.index : 0;
      const fn = asRecord(tc.function);

      let targetBlockIndex = toolBlocksByIndex.get(tcIdx);
      if (targetBlockIndex === undefined) {
        closeOpenBlock();
        targetBlockIndex = nextBlockIndex++;
        toolBlocksByIndex.set(tcIdx, targetBlockIndex);
        openBlockIndex = targetBlockIndex;
        openBlockType = 'tool_use';
        openToolIndex = tcIdx;
        writeSseEvent(res, 'content_block_start', {
          type: 'content_block_start',
          index: targetBlockIndex,
          content_block: {
            type: 'tool_use',
            id: typeof tc.id === 'string' ? tc.id : `toolu_${targetBlockIndex}`,
            name: typeof fn?.name === 'string' ? fn.name : 'tool',
            input: {},
          },
        });
      } else if (openBlockType !== 'tool_use' || openToolIndex !== tcIdx) {
        openBlockIndex = targetBlockIndex;
        openBlockType = 'tool_use';
        openToolIndex = tcIdx;
      }

      if (typeof fn?.arguments === 'string' && fn.arguments.length > 0) {
        writeSseEvent(res, 'content_block_delta', {
          type: 'content_block_delta',
          index: targetBlockIndex,
          delta: { type: 'input_json_delta', partial_json: fn.arguments },
        });
      }
    }
  };

  try {
    while (true) {
      if (options?.signal?.aborted) break;
      let timer: NodeJS.Timeout | null = null;
      const readResult = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            void reader.cancel().catch(() => {});
            reject(new Error(`Upstream SSE idle timeout after ${idleTimeoutMs}ms`));
          }, idleTimeoutMs);
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });
      const { done, value } = readResult;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr) as unknown;
          const record = asRecord(parsed);
          if (record) handlePayload(record);
        } catch {
          // Ignore malformed partial SSE frames from upstream.
        }
      }
    }

    buffer += decoder.decode();
    const trailing = buffer.trim();
    if (trailing.startsWith('data:')) {
      const dataStr = trailing.slice(5).trim();
      if (dataStr && dataStr !== '[DONE]') {
        try {
          const parsed = JSON.parse(dataStr) as unknown;
          const record = asRecord(parsed);
          if (record) handlePayload(record);
        } catch {
          // Ignore malformed trailing SSE frame.
        }
      }
    }

    ensureMessageStart();
    closeOpenBlock();
    if (inputTokens > 0 || outputTokens > 0) {
      onUsage?.({ promptTokens: inputTokens, completionTokens: outputTokens });
    }
    writeSseEvent(res, 'message_delta', {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage:
        inputTokens > 0
          ? { input_tokens: inputTokens, output_tokens: outputTokens }
          : { output_tokens: outputTokens },
    });
    writeSseEvent(res, 'message_stop', { type: 'message_stop' });
  } finally {
    options?.signal?.removeEventListener('abort', onAbort);
    await reader.cancel().catch(() => {});
  }
}
