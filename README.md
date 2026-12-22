# FreeBench

Live, open-source leaderboard and local 429 failover proxy for **free-tier LLM APIs** — [www.freebench.org](https://www.freebench.org).

FreeBench continuously tracks free developer endpoints across **15 providers**, pairs live rate/token limits and canary latency probes with independent benchmarks (**Epoch AI ECI**, **LiveBench**, **BFCL**, **SWE-bench**, **Aider Polyglot**), and runs **FB-Eval v2** to score stealth and newly launched models.

---

## Core Features

- **Live Free-Tier Leaderboard:** Filters for *Always Free*, *Direct API*, *Zero Data Training*, *Tool Calling*, *Vision*, *Open Weights*, and *1M+ Context*, plus *Stealth & Unranked Radar* and *Session Viability* badges (`Full Agent Loop` / `Short Tasks` / `1-Shot Chat`).
- **Zero-Config Local 429 Failover Proxy (`freebench proxy`):** Runs locally at `http://127.0.0.1:4141/v1`, auto-detects your free Direct API keys, routes `freebench/auto` (or `freebench/coding`, `freebench/reasoning`, `freebench/math`, `freebench/tools`) by live benchmarks + canary health, and automatically rotates on HTTP `429`/`503`/timeouts with full SSE streaming.
- **FB-Eval v2 (`/eval`):** 20 prompts seeded by month across **Coding (35%)**, **Tool Calling (20%)**, **IFEval (15%)**, and **Reasoning (30%)**. FreeBench deterministically grades the responses, which can vary between provider calls even at `temperature: 0`. The third-party `freebench_score` uses its own benchmark inputs.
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
| `.github/workflows/benchmarks.yml` | Every 12h | Full provider/benchmark/pulse sync, including credential-gated probes |
| `.github/workflows/eval.yml` | Every 6h | Runs FB-Eval v2 on prioritized stealth/unscored models using recurring always-free offerings (`eval_runs` + `models`) |
| `.github/workflows/ci.yml` | Push / PR | TypeScript check, ESLint, and Vitest suite |

### Scoring Methodology
- **FreeBench Composite (`0–100`):** `40% Epoch ECI + 35% LiveBench Global + 25% BFCL Overall` with cross-pillar z-score standardization and Bayesian shrinkage (`λ = 0.25`) for partial coverage.
- **FB-Eval v2:** A score covers a specific suite version, monthly seed, model, and provider. An incomplete run remains in history with no overall score and can’t replace a published result. Compare results from the same suite version and seed.

Apply the reviewed pending SQL migrations before running the updated evaluation and benchmark writers. They make incomplete aggregates nullable, publish completed results in a single database transaction, and protect benchmark scores from stale concurrent writes. See the [infrastructure runbook](docs/INFRASTRUCTURE.md) for the production workflow.

---

## Local Web Development

1. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
   FreeBench publishes discovery links under `https://www.freebench.org`, including when Vercel supplies its built-in project hostname. Set `SITE_URL` to your own origin for a local or self-hosted installation.
2. Apply the SQL migrations in `supabase/migrations/` in version order to the local database.
3. Verify before committing:
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run benchmark:router
   ```

The router benchmark replays a pinned offline catalog and reports route-planning p50/p95, selected catalog quality, shortlist regret, fallback depth, and provider-filter behavior. It does not call model providers or measure generated-answer quality; see [`docs/router-benchmark.md`](docs/router-benchmark.md).

---

## Contributing

Provider definitions live in `config/providers.json` and canonical model aliases live in `config/aliases.json`. PRs fixing rate limits, adding new zero-cost providers, or resolving unmapped model aliases are welcome!

## License

MIT
