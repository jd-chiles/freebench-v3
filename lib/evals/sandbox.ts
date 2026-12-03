import * as nodeModule from 'node:module';
import vm from 'node:vm';

export interface SandboxTestResult {
  passed: boolean;
  passedTests: number;
  totalTests: number;
  error?: string;
}

/**
 * Strips inline `<think>...</think>`, `<thought>...</thought>`, and `<reasoning>...</reasoning>`
 * blocks—including unclosed trailing blocks and orphan closing tags (common on vLLM/NIM/Qwen3)—
 * so deterministic graders evaluate only the model's final answer.
 */
export function stripThinkingTags(raw: string): string {
  let cleaned = raw
    .replace(/<(think|thought|reasoning)>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(think|thought|reasoning)>[\s\S]*$/gi, '');

  // Handle orphan closing tags when the chat template injected `<think>` in the prompt
  if (/<\/(?:think|thought|reasoning)>/i.test(cleaned)) {
    cleaned = cleaned.replace(/^[\s\S]*?<\/(?:think|thought|reasoning)>\s*/i, '');
  }
  return cleaned.trim();
}

/**
 * Key-order-independent structural equality for deterministic grader assertions.
 */
export function canonicalDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!canonicalDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!canonicalDeepEqual(objA[key], objB[key])) return false;
  }
  return true;
}

/**
 * Extracts JS/TS solution code from Markdown fences (or raw text), handles multiple or
 * unclosed fences, and strips ES/CommonJS export keywords.
 */
export function extractCodeBlock(raw: string): string {
  const trimmed = stripThinkingTags(raw);
  const typedMatches = Array.from(
    trimmed.matchAll(/```(?:js|javascript|ts|typescript)\s*\r?\n([\s\S]*?)```/gi),
    (m) => m[1] ?? ''
  ).filter((s) => s.trim().length > 0);
  const anyMatches = Array.from(
    trimmed.matchAll(/```\w*\s*\r?\n([\s\S]*?)```/g),
    (m) => m[1] ?? ''
  ).filter((s) => s.trim().length > 0);

  let body: string | null = null;
  if (typedMatches.length > 0) {
    body = typedMatches.reduce((best, cur) => (cur.length > best.length ? cur : best));
  } else if (anyMatches.length > 0) {
    body = anyMatches.reduce((best, cur) => (cur.length > best.length ? cur : best));
  } else {
    const unclosed = trimmed.match(/```(?:js|javascript|ts|typescript|\w*)\s*\r?\n([\s\S]*)$/i);
    body = unclosed?.[1] ?? trimmed;
  }

  return body
    .replace(/^\s*export\s+default\s+/gm, '')
    .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm, '')
    .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, '')
    .replace(/^\s*module\.exports\s*=.*$/gm, '')
    .trim();
}

function extractBalancedAt(text: string, start: number): string {
  const openChar = text[start]!;
  const closeChar = openChar === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start);
}

/**
 * Extracts a JSON object or array string from Markdown fences or surrounding prose,
 * preferring ```json fences and valid JSON objects over inline prose brackets.
 */
export function extractJsonPayload(raw: string): string {
  const trimmed = stripThinkingTags(raw);

  const jsonFence = trimmed.match(/```json\s*\r?\n([\s\S]*?)```/i);
  if (jsonFence?.[1]) {
    return jsonFence[1].trim();
  }

  const plainFence = trimmed.match(/```\s*\r?\n([\s\S]*?)```/);
  if (plainFence?.[1]) {
    const candidate = plainFence[1].trim();
    if (candidate.startsWith('{') || candidate.startsWith('[')) {
      return candidate;
    }
  }

  const validCandidates: string[] = [];
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch !== '{' && ch !== '[') continue;
    const candidate = extractBalancedAt(trimmed, i);
    try {
      JSON.parse(candidate);
      if (ch === '{') return candidate; // Prefer first valid JSON object immediately
      validCandidates.push(candidate);
      i += candidate.length - 1;
    } catch {
      // Not valid JSON; keep scanning
    }
  }

  if (validCandidates.length > 0) {
    return validCandidates[0]!;
  }

  const firstObj = trimmed.indexOf('{');
  const firstArr = trimmed.indexOf('[');
  const start =
    firstObj !== -1 && (firstArr === -1 || firstObj < firstArr) ? firstObj : firstArr;
  return start === -1 ? trimmed : extractBalancedAt(trimmed, start);
}

/**
 * Runs candidate JS code + a deterministic test harness inside an isolated Node `vm` context
 * with zero host globals (`process`, `require`, `fs`) and a strict CPU/async timeout.
 */
export async function runSandboxedJsTests(
  candidateCode: string,
  harnessCode: string,
  timeoutMs: number = 1000
): Promise<SandboxTestResult> {
  let passedTests = 0;
  let totalTests = 0;

  const sandboxGlobals = Object.create(null) as Record<string, unknown>;
  Object.assign(sandboxGlobals, {
    JSON,
    Math,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Map,
    Set,
    RegExp,
    Error,
    TypeError,
    RangeError,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout: (fn: () => void, ms?: number) => {
      const bounded = Math.min(Math.max(0, Number(ms) || 0), 50);
      return setTimeout(fn, bounded);
    },
    __record: (ok: boolean) => {
      totalTests += 1;
      if (ok) passedTests += 1;
    },
    __deepEqual: (a: unknown, b: unknown) => canonicalDeepEqual(a, b),
  });

  const stripTsIfSupported = (code: string): string | null => {
    const mod = nodeModule as unknown as {
      stripTypeScriptTypes?: (src: string, opts?: { mode?: 'strip' | 'transform' }) => string;
    };
    if (typeof mod.stripTypeScriptTypes !== 'function') return null;
    try {
      return mod.stripTypeScriptTypes(code, { mode: 'strip' });
    } catch {
      return null;
    }
  };

  const runAttempt = (code: string) => {
    const context = vm.createContext(sandboxGlobals);
    const wrapped = `(async () => {\n${code}\n;\n${harnessCode}\n})()`;
    return vm.runInContext(wrapped, context, { timeout: timeoutMs }) as Promise<unknown>;
  };

  let timerHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    let execution: Promise<unknown>;
    try {
      execution = runAttempt(candidateCode);
    } catch (compileErr) {
      const isSyntaxErr =
        compileErr instanceof SyntaxError ||
        (compileErr !== null &&
          typeof compileErr === 'object' &&
          (compileErr as { name?: string }).name === 'SyntaxError');
      const stripped = isSyntaxErr ? stripTsIfSupported(candidateCode) : null;
      if (!stripped) throw compileErr;
      passedTests = 0;
      totalTests = 0;
      execution = runAttempt(stripped);
    }
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timerHandle = setTimeout(() => {
        reject(new Error(`Async execution timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });
    await Promise.race([execution, timeoutPromise]);

    return {
      passed: totalTests > 0 && passedTests === totalTests,
      passedTests,
      totalTests,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      passed: false,
      passedTests,
      totalTests,
      error: msg,
    };
  } finally {
    if (timerHandle) {
      clearTimeout(timerHandle);
    }
  }
}
