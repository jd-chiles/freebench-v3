# FreeBench

Live, open-source leaderboard and local 429 failover proxy for **free-tier LLM APIs** — [www.freebench.org](https://www.freebench.org).

FreeBench continuously tracks free developer endpoints across **15 providers**, pairs live rate/token limits and canary latency probes with independent benchmarks (**Epoch AI ECI**, **LiveBench**, **BFCL**, **SWE-bench**, **Aider Polyglot**), and runs **FB-Eval v2** to score stealth and newly launched models.

---

## Core Features

- **Live Free-Tier Leaderboard:** Filters for *Always Free*, *Direct API*, *Zero Data Training*, *Tool Calling*, *Vision*, *Open Weights*, and *1M+ Context*, plus *Stealth & Unranked Radar* and *Session Viability* badges (`Full Agent Loop` / `Short Tasks` / `1-Shot Chat`).
- **Zero-Config Local 429 Failover Proxy (`freebench proxy`):** Runs locally at `http://127.0.0.1:4141/v1`, auto-detects your free Direct API keys, routes `freebench/auto` (or `freebench/coding`, `freebench/reasoning`, `freebench/math`, `freebench/tools`) by live benchmarks + canary health, and automatically rotates on HTTP `429`/`503`/timeouts with full SSE streaming.
- **FB-Eval v2 Deterministic Self-Eval (`/eval`):** 20 monthly-seeded prompts across **Coding (30%)**, **Tool Calling (25%)**, **IFEval (15%)**, and **Reasoning (30%)** graded inside an isolated Node VM sandbox at `temperature: 0` — kept strictly separate from third-party `freebench_score`.
- **Multi-Provider Stack Builder (`/stack`):** Generates copy-ready configs for **Local Proxy**, **LiteLLM**, **OpenCode**, **TypeScript SDK**, and `.env.example` excluding harness-only tiers from Direct API failover.
- **Public API, CLI & MCP Server:** `/api/v1/models`, `/api/v1/route`, `/llms.txt`, `freebench` CLI, and `freebench-mcp` stdio MCP server.

---

## Quickstart: FreeBench Auto-Router (Local 429 Failover)

1. **Start the Auto-Router with 0 API keys required** (Pollinations, Kilo Gateway `:free`, and OVHcloud work anonymously out of the box; add free keys for Groq, Google AI Studio, OpenRouter, Cerebras, NVIDIA NIM, Mistral, etc. in `.env.local` for deep failover):
   ```bash
   npx freebench proxy
   ```
   Open **`http://127.0.0.1:4141/ui`** in your browser to watch live routes, cooldown timers, and estimated money saved.
2. **Point Cursor, Cline, Aider, OpenCode, or the OpenAI SDK at:**
   - **Base URL:** `http://127.0.0.1:4141/v1`
   - **API Key:** `freebench-local`
   - **Model:** `freebench/auto` (or any `freebench/<canonical_id>`)
3. **Or point Claude Code (Anthropic `/v1/messages` adapter) at:**
   ```bash
   export ANTHROPIC_BASE_URL="http://127.0.0.1:4141"
   export ANTHROPIC_API_KEY="freebench-local"
   claude --model freebench/agentic-coding
   ```

See [`/proxy`](https://www.freebench.org/proxy) for full CLI flags, virtual aliases, and IDE setup snippets.

---

## CLI, MCP & Standalone Bundle

```bash
# Route & rankings from your terminal (zero-clone)
npx freebench route agentic-coding --always-free --zero-training
npx freebench best coding --limit=10

# Stdio MCP server for Claude Code / Cursor / OpenCode
npx freebench-mcp

# Build standalone publishable npm package (packages/cli)
npm run build:cli
```

---

## Architecture & Automation

| Workflow | Schedule | Purpose |
| :--- | :--- | :--- |
| `.github/workflows/sync.yml` | Hourly | Polls 15 providers, updates free limits, runs rotating canary TTFT/uptime probes |
| `.github/workflows/benchmarks.yml` | Every 12h | Ingests Epoch ECI, LiveBench, BFCL, SWE-bench, Aider, and Model Pulse feeds |
| `.github/workflows/eval.yml` | Every 6h | Runs FB-Eval v2 on prioritized stealth/unscored models (`eval_runs` + `models`) |
| `.github/workflows/ci.yml` | Push / PR | TypeScript check, ESLint, and Vitest suite |

### Scoring Methodology
- **FreeBench Composite (`0–100`):** `40% Epoch ECI + 35% LiveBench Global + 25% BFCL Overall` with cross-pillar z-score standardization and Bayesian shrinkage (`λ = 0.25`) for partial coverage.
- **FB-Eval v2:** Independent deterministic score stored alongside `freebench_score` without altering third-party rankings.

---

## Local Web Development

1. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
   FreeBench publishes discovery links under `https://www.freebench.org`, including when Vercel supplies its built-in project hostname. Set `SITE_URL` to your own origin for a local or self-hosted installation.
2. Apply SQL migrations in `supabase/migrations/` (`0001` through `0004`).
3. Verify before committing:
   ```bash
   npm run typecheck
   npm run lint
   npm test
   ```

---

## Contributing

Provider definitions live in `config/providers.json` and canonical model aliases live in `config/aliases.json`. PRs fixing rate limits, adding new zero-cost providers, or resolving unmapped model aliases are welcome!

## License

MIT
