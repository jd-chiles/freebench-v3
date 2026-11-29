# freebench

CLI, MCP server, and zero-config local OpenAI-compatible 429 failover proxy powered by [FreeBench](https://freebench.org).

## Local Failover Proxy (`freebench proxy`)

Pool your free Direct API keys (`GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GOOGLE_AI_API_KEY`, `CEREBRAS_API_KEY`, `NVIDIA_API_KEY`, `MISTRAL_API_KEY`, plus zero-key Pollinations) behind a single local endpoint (`http://127.0.0.1:4141/v1`):

```bash
npx freebench proxy --task=agentic-coding --always-free --zero-training
```

Point Cursor, Cline, Aider, OpenCode, or the OpenAI SDK at:

- **Base URL:** `http://127.0.0.1:4141/v1`
- **API Key:** `freebench-local`
- **Model:** `freebench/auto` (or `freebench/coding`, `freebench/reasoning`, `freebench/math`, `freebench/tools`)

## CLI Routing & Rankings

```bash
npx freebench route agentic-coding --always-free --zero-training
npx freebench best coding --limit=10
```

## MCP Server (`freebench-mcp`)

Expose live free LLM rankings and routing directly inside Claude Code, Cursor, or OpenCode via stdio MCP:

```bash
npx freebench-mcp
```
