# freebench

CLI, MCP server, and zero-config local OpenAI-compatible 429 failover proxy powered by [FreeBench](https://www.freebench.org).

## Local Failover Proxy (`freebench proxy`)

**Recurring-free routes are the default.** Kilo Gateway (`:free` models) supports anonymous access. OVHcloud AI Endpoints use time-limited Public Cloud trial credits. Pollinations requires `POLLINATIONS_API_KEY` and positive eligible balance, even for its $0 models. Add provider keys for deeper multi-provider failover behind `http://127.0.0.1:4141/v1`. Pass `--include-trial-credit` to allow trial routes that may become billable; `--always-free` is retained as an explicit alias for the default.

```bash
npx freebench proxy --task=agentic-coding --always-free --zero-training
```

- **Live Status Dashboard:** Open `http://127.0.0.1:4141/ui` to inspect active routes, 429 cooldown timers, failover logs, and estimated \$ saved.
- **Opt-in 429 Alerts:** Pass `--report-429` (or set `FREEBENCH_REPORT_429=1`) to anonymously report upstream 429 rate limits back to FreeBench.

Point **Cursor, Cline, Aider, OpenCode, or the OpenAI SDK** at:

- **Base URL:** `http://127.0.0.1:4141/v1`
- **API Key:** `freebench-local`
- **Model:** `freebench/auto` (or `freebench/coding`, `freebench/reasoning`, `freebench/math`, `freebench/tools`)

Point **Claude Code** at the built-in Anthropic `/v1/messages` adapter:

```bash
export ANTHROPIC_BASE_URL="http://127.0.0.1:4141"
export ANTHROPIC_API_KEY="freebench-local"
claude --model freebench/agentic-coding
```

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
