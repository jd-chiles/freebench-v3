'use client';

import { useState } from 'react';
import { CopyButton } from '@/components/CopyButton';

interface SetupTab {
  id: 'cursor-cline' | 'claude-code' | 'aider' | 'opencode' | 'sdk' | 'curl';
  label: string;
  hint: string;
  code: string;
}

const SETUP_TABS: ReadonlyArray<SetupTab> = [
  {
    id: 'cursor-cline',
    label: 'Cursor / Cline / Roo',
    hint: 'Use OpenAI Compatible mode in Settings -> Models / API Provider.',
    code: `Provider: OpenAI Compatible
Base URL: http://127.0.0.1:4141/v1
API Key:  freebench-local
Model:    freebench/auto`,
  },
  {
    id: 'claude-code',
    label: 'Claude Code',
    hint: 'Uses the built-in Anthropic /v1/messages adapter with streaming & tool calls.',
    code: `export ANTHROPIC_BASE_URL="http://127.0.0.1:4141"
export ANTHROPIC_API_KEY="freebench-local"
claude --model freebench/agentic-coding`,
  },
  {
    id: 'aider',
    label: 'Aider',
    hint: 'Point Aider at the local proxy and pick any virtual task alias.',
    code: `export OPENAI_API_BASE="http://127.0.0.1:4141/v1"
export OPENAI_API_KEY="freebench-local"
aider --model openai/freebench/agentic-coding`,
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    hint: 'Save as opencode.json in your project root.',
    code: `{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "freebench-proxy": {
      "npm": "@ai-sdk/openai-compatible",
      "options": {
        "baseURL": "http://127.0.0.1:4141/v1",
        "apiKey": "freebench-local"
      },
      "models": {
        "freebench/auto": {},
        "freebench/coding": {}
      }
    }
  },
  "model": "freebench-proxy/freebench/auto",
  "small_model": "freebench-proxy/freebench/coding"
}`,
  },
  {
    id: 'sdk',
    label: 'OpenAI TS / Python',
    hint: 'Drop-in replacement for any OpenAI SDK client with streaming.',
    code: `// TypeScript / Node
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:4141/v1",
  apiKey: "freebench-local",
});

const stream = await client.chat.completions.create({
  model: "freebench/auto",
  stream: true,
  messages: [{ role: "user", content: "Refactor this function cleanly." }],
});`,
  },
  {
    id: 'curl',
    label: 'cURL & Health',
    hint: 'Inspect live active routes, cooldowns, and failover headers.',
    code: `# Chat completion with automatic 429 failover
curl -i http://127.0.0.1:4141/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "freebench/auto",
    "messages": [{ "role": "user", "content": "Say hello in 5 words." }]
  }'

# Check active providers, cooldowns, and request counters
curl http://127.0.0.1:4141/health`,
  },
];

/**
 * Interactive tool-configuration tabs for connecting coding agents and SDKs
 * to the FreeBench Local Failover Proxy.
 */
export function ProxySetupTabs() {
  const [activeId, setActiveId] = useState<SetupTab['id']>('cursor-cline');
  const active = SETUP_TABS.find((t) => t.id === activeId) ?? SETUP_TABS[0]!;

  return (
    <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Agent setup">
          {SETUP_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active.id === tab.id}
              onClick={() => setActiveId(tab.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                active.id === tab.id
                  ? 'bg-emerald-500 font-semibold text-zinc-950'
                  : 'bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <CopyButton text={active.code} label="Copy snippet" />
      </div>

      <p className="text-xs text-zinc-400">{active.hint}</p>

      <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-200">
        <code>{active.code}</code>
      </pre>
    </div>
  );
}
