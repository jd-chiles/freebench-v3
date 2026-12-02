/**
 * FreeBench Gen 2 Auto Router — Zero-Latency Prompt & Request Analyzer
 *
 * Classifies incoming OpenAI-format chat completion requests in <1ms without
 * making an extra LLM call. Extracts:
 *  - Detected task domain (agentic-coding, coding, reasoning, math, tool-calling,
 *    vision, long-context, general-chat)
 *  - Complexity tier (trivial, standard, complex, frontier)
 *  - Hard capability requirements (vision, tools, json mode, min context window)
 *  - Estimated input & output token budgets
 */

export type DetectedTask =
  | 'agentic-coding'
  | 'coding'
  | 'reasoning'
  | 'math'
  | 'tool-calling'
  | 'vision'
  | 'long-context'
  | 'general-chat';

export type ComplexityTier = 'trivial' | 'standard' | 'complex' | 'frontier';

export interface PromptAnalysis {
  task: DetectedTask;
  secondaryTask: DetectedTask | null;
  complexity: ComplexityTier;
  confidence: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  requiredContextWindow: number;
  requiresVision: boolean;
  requiresTools: boolean;
  requiresJsonMode: boolean;
  isMultiTurn: boolean;
  turnCount: number;
  signals: string[];
}

interface TextExtraction {
  systemText: string;
  userText: string;
  latestUserText: string;
  allText: string;
  hasVisionBlock: boolean;
  hasToolHistory: boolean;
  turnCount: number;
}

const LONG_CONTEXT_THRESHOLD_TOKENS = 28_000;
const CONTEXT_HEADROOM_MULTIPLIER = 1.2;

const CODE_FENCE_RE = /```[\s\S]*?```/g;
const CODE_SYNTAX_RE =
  /\b(function|const|let|var|async|await|import|export|interface|type|class|def|return|SELECT|INSERT|UPDATE|CREATE TABLE|kubectl|docker|git diff|npm run|pytest|cargo|gcc|cmake|traceback|TypeError|ReferenceError|SyntaxError|NullPointerException)\b/gi;
const FILE_PATH_RE =
  /(?:^|[\s(`'"])(?:[\w.-]+\/)+[\w.-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|cpp|c|h|cs|rb|php|sql|sh|yaml|yml|json|toml|md|css|html)\b/g;
const DIFF_OR_PATCH_RE = /(^|\n)(diff --git|@@ -\d+,\d+ \+\d+,\d+ @@|\+\+\+ b\/|--- a\/)/m;

const MATH_LATEX_RE = /(\$\$[\s\S]+?\$\$|\\frac\{|\\sum|\\int|\\sqrt|\\alpha|\\beta|\\theta|\\nabla|\\partial|\\infty|\\forall|\\exists|\\implies)/g;
const MATH_TERMS_RE =
  /\b(prove|proof|theorem|lemma|corollary|eigenvalue|eigenvector|derivative|integral|differential equation|probability|bayesian|combinatorics|polynomial|matrix|determinant|optimize|convex|lagrangian|big-o|asymptotic|recurrence relation|modulo|prime factorization)\b/gi;

const REASONING_TERMS_RE =
  /\b(analyze|architecture|trade-?offs?|compare and contrast|root cause|first principles|step[- ]by[- ]step|evaluate|critique|strategy|design a system|security audit|edge cases|failure modes|postmortem|synthesis|deep dive|hypothesize|deduce|counterexample)\b/gi;

const AGENTIC_TERMS_RE =
  /\b(refactor|implement|overhaul|migrate|debug|fix the bug|fix this error|write tests|unit test|integration test|pull request|codebase|repository|repo|endpoint|middleware|schema|database migration|ci\/cd|dockerfile|deploy|build a|create a)\b/gi;

const TRIVIAL_GREETING_RE =
  /^\s*(hi|hello|hey|yo|sup|thanks|thank you|ok|okay|ping|test|testing|good morning|good afternoon|good evening|how are you|what's up|whats up)[!?. ]*$/i;

const SIMPLE_TRANSFORM_RE =
  /^\s*(translate|summarize|tldr|rewrite|paraphrase|fix grammar|spell ?check|format as|convert to|define|what is|who is|when was|list \d+)\b/i;

function extractMessageContent(content: unknown): {
  text: string;
  hasVision: boolean;
  imageCount: number;
} {
  if (typeof content === 'string') {
    return { text: content, hasVision: false, imageCount: 0 };
  }
  if (!Array.isArray(content)) {
    return { text: '', hasVision: false, imageCount: 0 };
  }

  const parts: string[] = [];
  let imageCount = 0;

  for (const part of content) {
    if (!part || typeof part !== 'object') continue;
    const rec = part as Record<string, unknown>;
    const type = typeof rec.type === 'string' ? rec.type.toLowerCase() : '';
    if (
      type === 'image_url' ||
      type === 'input_image' ||
      type === 'image' ||
      rec.image_url !== undefined
    ) {
      imageCount += 1;
      continue;
    }
    if (typeof rec.text === 'string') {
      parts.push(rec.text);
    } else if (typeof rec.content === 'string') {
      parts.push(rec.content);
    }
  }

  return { text: parts.join('\n'), hasVision: imageCount > 0, imageCount };
}

interface ExtendedTextExtraction extends TextExtraction {
  imageCount: number;
  toolCallChars: number;
}

function extractMessages(body: Record<string, unknown>): ExtendedTextExtraction {
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const systemParts: string[] = [];
  const userParts: string[] = [];
  const allParts: string[] = [];
  let latestUserText = '';
  let hasVisionBlock = false;
  let imageCount = 0;
  let hasToolHistory = false;
  let toolCallChars = 0;

  for (const msg of rawMessages) {
    if (!msg || typeof msg !== 'object') continue;
    const rec = msg as Record<string, unknown>;
    const role = typeof rec.role === 'string' ? rec.role.toLowerCase() : 'user';
    const extracted = extractMessageContent(rec.content);

    if (extracted.hasVision) {
      hasVisionBlock = true;
      imageCount += extracted.imageCount;
    }
    if (role === 'tool' || Array.isArray(rec.tool_calls)) {
      hasToolHistory = true;
    }
    if (Array.isArray(rec.tool_calls) && rec.tool_calls.length > 0) {
      try {
        toolCallChars += JSON.stringify(rec.tool_calls).length;
      } catch {
        toolCallChars += rec.tool_calls.length * 160;
      }
    }

    if (extracted.text) {
      allParts.push(extracted.text);
      if (role === 'system' || role === 'developer') {
        systemParts.push(extracted.text);
      } else if (role === 'user') {
        userParts.push(extracted.text);
        latestUserText = extracted.text;
      }
    }
  }

  return {
    systemText: systemParts.join('\n'),
    userText: userParts.join('\n'),
    latestUserText,
    allText: allParts.join('\n'),
    hasVisionBlock,
    imageCount,
    hasToolHistory,
    toolCallChars,
    turnCount: rawMessages.length,
  };
}

function computeNonAsciiRatio(text: string): number {
  if (!text) return 0;
  const sample = text.length > 4_000 ? text.slice(0, 4_000) : text;
  let nonAscii = 0;
  for (let i = 0; i < sample.length; i += 1) {
    if (sample.charCodeAt(i) > 0x7f) nonAscii += 1;
  }
  return nonAscii / sample.length;
}

/**
 * Fast token estimator calibrated for English, code, JSON tool schemas, CJK/non-ASCII,
 * `tool_calls` history, and multimodal image blocks.
 */
export function estimateRequestTokens(
  body: Record<string, unknown>,
  extraction?: ExtendedTextExtraction
): number {
  const ext = extraction ?? extractMessages(body);
  const textLen = ext.allText.length;
  const codeFences = ext.allText.match(CODE_FENCE_RE);
  const nonAsciiRatio = computeNonAsciiRatio(ext.allText);
  const charsPerToken =
    nonAsciiRatio > 0.2 ? 1.8 : codeFences && codeFences.length > 0 ? 3.5 : 4.0;
  let tokens = Math.ceil(textLen / charsPerToken);

  // Add overhead for message framing
  tokens += ext.turnCount * 6;

  // Add overhead for assistant tool_calls history
  if (ext.toolCallChars > 0) {
    tokens += Math.ceil(ext.toolCallChars / 3.4);
  }

  // Add overhead for tool/function definitions
  if (Array.isArray(body.tools) && body.tools.length > 0) {
    try {
      tokens += Math.ceil(JSON.stringify(body.tools).length / 3.4);
    } catch {
      tokens += body.tools.length * 120;
    }
  }

  // Add per-image token overhead
  if (ext.imageCount > 0) {
    tokens += ext.imageCount * 1024;
  }

  return Math.max(16, tokens);
}

function countMatches(text: string, regex: RegExp): number {
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

/**
 * Analyzes an OpenAI-compatible `/chat/completions` body and produces a structured
 * `PromptAnalysis` used by the Gen 2 Cascade Planner.
 */
export function analyzePrompt(body: Record<string, unknown>): PromptAnalysis {
  const ext = extractMessages(body);
  const estimatedInputTokens = estimateRequestTokens(body, ext);

  const requestedMaxTokens =
    typeof body.max_tokens === 'number' && Number.isFinite(body.max_tokens) && body.max_tokens > 0
      ? Math.min(32_768, Math.floor(body.max_tokens))
      : typeof body.max_completion_tokens === 'number' &&
          Number.isFinite(body.max_completion_tokens) &&
          body.max_completion_tokens > 0
        ? Math.min(32_768, Math.floor(body.max_completion_tokens))
        : null;

  const requiresVision = ext.hasVisionBlock;
  const requiresTools =
    (Array.isArray(body.tools) && body.tools.length > 0) ||
    (Array.isArray(body.functions) && body.functions.length > 0) ||
    ext.hasToolHistory ||
    (body.tool_choice !== undefined && body.tool_choice !== 'none');

  const responseFormat = body.response_format as Record<string, unknown> | undefined;
  const requiresJsonMode =
    responseFormat !== undefined &&
    (responseFormat.type === 'json_object' || responseFormat.type === 'json_schema');

  const signals: string[] = [];
  const scores: Record<DetectedTask, number> = {
    'agentic-coding': 0,
    coding: 0,
    reasoning: 0,
    math: 0,
    'tool-calling': 0,
    vision: 0,
    'long-context': 0,
    'general-chat': 1.0, // mild baseline
  };

  // Focus classification primarily on the latest user turn, blending system/prior turns
  // when the latest turn is a short follow-up (e.g. "try again", "why did that fail?").
  const trimmedLatest = ext.latestUserText.trim();
  const focusText =
    trimmedLatest.length > 0 && trimmedLatest.length < 80 && ext.turnCount > 1
      ? [ext.latestUserText, ext.systemText, ext.userText].filter(Boolean).join('\n')
      : ext.latestUserText || ext.userText || ext.allText;
  const fullText = ext.allText;

  // 1. Vision signals
  if (requiresVision) {
    scores.vision += 12;
    signals.push('image_input');
  }

  // 2. Long-context signals
  if (estimatedInputTokens >= LONG_CONTEXT_THRESHOLD_TOKENS) {
    scores['long-context'] += 8 + Math.min(6, (estimatedInputTokens - LONG_CONTEXT_THRESHOLD_TOKENS) / 15_000);
    signals.push(`long_context:${estimatedInputTokens}tok`);
  }

  // 3. Coding & Agentic Coding signals
  const fenceCount = countMatches(fullText, CODE_FENCE_RE);
  const syntaxCount = countMatches(focusText, CODE_SYNTAX_RE);
  const filePathCount = countMatches(focusText, FILE_PATH_RE);
  const hasDiff = DIFF_OR_PATCH_RE.test(fullText);
  const agenticHits = countMatches(focusText, AGENTIC_TERMS_RE);

  if (fenceCount > 0) {
    scores.coding += Math.min(6, fenceCount * 2.5);
    scores['agentic-coding'] += Math.min(5, fenceCount * 2.0);
    signals.push(`code_fences:${fenceCount}`);
  }
  if (syntaxCount > 0) {
    scores.coding += Math.min(5, syntaxCount * 1.1);
    scores['agentic-coding'] += Math.min(4, syntaxCount * 0.8);
    signals.push(`code_syntax:${syntaxCount}`);
  }
  if (filePathCount > 0) {
    scores['agentic-coding'] += Math.min(5, filePathCount * 1.8);
    scores.coding += Math.min(3, filePathCount * 1.0);
    signals.push(`file_paths:${filePathCount}`);
  }
  if (hasDiff) {
    scores['agentic-coding'] += 5;
    scores.coding += 3;
    signals.push('git_diff');
  }
  if (agenticHits > 0) {
    scores['agentic-coding'] += Math.min(6, agenticHits * 2.2);
    scores.coding += Math.min(4, agenticHits * 1.4);
    signals.push(`agentic_verbs:${agenticHits}`);
  }

  // 4. Tool-calling signals
  if (requiresTools) {
    scores['tool-calling'] += 6;
    signals.push('tools_present');
    if (scores.coding >= 3 || scores['agentic-coding'] >= 3 || ext.hasToolHistory) {
      scores['agentic-coding'] += 5;
      signals.push('agentic_tool_loop');
    }
  }

  // 5. Math signals
  const latexHits = countMatches(focusText, MATH_LATEX_RE);
  const mathTermHits = countMatches(focusText, MATH_TERMS_RE);
  if (latexHits > 0) {
    scores.math += Math.min(8, latexHits * 3.0);
    signals.push(`latex:${latexHits}`);
  }
  if (mathTermHits > 0) {
    scores.math += Math.min(7, mathTermHits * 2.2);
    signals.push(`math_terms:${mathTermHits}`);
  }

  // 6. Reasoning signals
  const reasoningHits = countMatches(focusText, REASONING_TERMS_RE);
  if (reasoningHits > 0) {
    scores.reasoning += Math.min(7, reasoningHits * 2.1);
    signals.push(`reasoning_terms:${reasoningHits}`);
  }

  // 7. Trivial / simple chat signals
  const trimmedFocus = focusText.trim();
  const isTrivialGreeting =
    TRIVIAL_GREETING_RE.test(trimmedFocus) && !requiresTools && !requiresVision && ext.turnCount <= 3;
  const isSimpleTransform =
    SIMPLE_TRANSFORM_RE.test(trimmedFocus) && trimmedFocus.length < 320 && fenceCount === 0;

  if (isTrivialGreeting) {
    scores['general-chat'] += 10;
    signals.push('trivial_greeting');
  } else if (isSimpleTransform && !requiresTools && !requiresVision) {
    scores['general-chat'] += 4;
    signals.push('simple_transform');
  }

  // Rank tasks
  const ranked = (Object.entries(scores) as Array<[DetectedTask, number]>).sort(
    (a, b) => b[1] - a[1]
  );

  // Vision is a hard override if image blocks are present
  let task: DetectedTask = requiresVision ? 'vision' : ranked[0]![0];
  const topScore = scores[task];
  const runnerUp = ranked.find(([t]) => t !== task);
  const secondaryTask = runnerUp && runnerUp[1] >= 2.5 ? runnerUp[0] : null;

  // If long-context is dominant but user is clearly doing coding/reasoning, keep primary task
  // and let requiredContextWindow enforce the context gate.
  if (
    task === 'long-context' &&
    secondaryTask &&
    (secondaryTask === 'agentic-coding' || secondaryTask === 'coding' || secondaryTask === 'reasoning') &&
    scores[secondaryTask] >= 5
  ) {
    task = secondaryTask;
  }

  // Compute complexity tier
  let complexity: ComplexityTier = 'standard';
  const totalDomainSignal =
    scores['agentic-coding'] + scores.coding + scores.reasoning + scores.math;

  if (isTrivialGreeting || (task === 'general-chat' && estimatedInputTokens < 180 && !requiresTools && !requiresJsonMode)) {
    complexity = 'trivial';
  } else if (
    totalDomainSignal >= 11 ||
    estimatedInputTokens >= 16_000 ||
    (requiresTools && (scores['agentic-coding'] >= 7 || ext.turnCount >= 6)) ||
    (task === 'math' && latexHits >= 2) ||
    (task === 'reasoning' && reasoningHits >= 3 && trimmedFocus.length > 400)
  ) {
    complexity = 'frontier';
  } else if (
    totalDomainSignal >= 5.5 ||
    estimatedInputTokens >= 4_000 ||
    requiresTools ||
    requiresJsonMode ||
    fenceCount >= 1
  ) {
    complexity = 'complex';
  }

  const estimatedOutputTokens =
    requestedMaxTokens ??
    (complexity === 'trivial'
      ? 256
      : complexity === 'standard'
        ? 1024
        : complexity === 'complex'
          ? 2048
          : 4096);

  const requiredContextWindow = Math.ceil(
    (estimatedInputTokens + estimatedOutputTokens) * CONTEXT_HEADROOM_MULTIPLIER
  );

  const secondScore = runnerUp ? runnerUp[1] : 0;
  const confidence =
    topScore <= 1
      ? 0.5
      : Math.min(0.99, Math.max(0.55, topScore / (topScore + Math.max(1, secondScore * 0.6))));

  return {
    task,
    secondaryTask,
    complexity,
    confidence: Number(confidence.toFixed(2)),
    estimatedInputTokens,
    estimatedOutputTokens,
    requiredContextWindow,
    requiresVision,
    requiresTools,
    requiresJsonMode,
    isMultiTurn: ext.turnCount > 2,
    turnCount: ext.turnCount,
    signals,
  };
}
