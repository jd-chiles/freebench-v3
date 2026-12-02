# Changelog

All notable changes to FreeBench are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2026-12-02

## [0.3.0] - 2026-11-30

### Added
- **OVHcloud AI Endpoints (`ovhcloud`):** Keyless free-tier Direct API provider (`2 RPM / model / IP`, EU-hosted, zero prompt training) across provider ingestion (`lib/providers/ovhcloud.ts`), router, Auto-Router proxy, canary probes, FB-Eval, stack builder, `/proxy`, and CLI.

### Fixed
- **Anthropic `/v1/messages` reasoning SSE & fallback (`lib/proxy/anthropic.ts`):** Streams `delta.reasoning` / `delta.reasoning_content` as `thinking` / `thinking_delta` SSE blocks, flushes trailing buffered SSE frames, and falls back to reasoning text when `content` and `tool_calls` are empty.

## [0.2.0] - 2026-11-30

### Added
- **FreeBench Auto-Router (`/proxy`, `freebench proxy`):**
  - Anthropic `/v1/messages` translation endpoint (`lib/proxy/anthropic.ts`) for Claude Code (`ANTHROPIC_BASE_URL=http://127.0.0.1:4141`), supporting streaming SSE and tool calls.
  - Self-contained live status dashboard at `GET /ui` (`lib/proxy/dashboard.ts`) displaying active routes, cooldown timers, recent activity, and estimated savings.
  - Opt-in `--report-429` telemetry and crowdsourced `rate_limit_reports_24h` route weighting.
  - Redesigned `/proxy` onboarding around 0-API-key quickstart and plain-English explanations.
- **FB-Eval v2.1 (`lib/evals/`):**
  - Day-0 `agentic_coding_score` fallback in `lib/scoring/composite.ts` from FB-Eval Code Execution + Tool Use + Reasoning pillars when external coding benchmarks haven't published yet.
  - `--frontier` and `--sweep` CLI modes plus 10-provider parallel max-sweep GitHub Action (`.github/workflows/eval-sweep.yml`).
- **Automated X Post Draft Studio (`/social`, `scripts/social.ts`, `.github/workflows/social.yml`):**
  - Curates high-signal `#1` leader changes, FB-Eval v2.1 runs, major free-tier drops/additions, and KOL releases with contextual hashtags and 1-click `Post to X` intent links + Slack/Discord webhook digests.
- **Professional SemVer Tooling:**
  - Single source of truth in `lib/version.ts` synced across web UI, APIs, MCP server, OpenGraph cards, CLI `--version`, and `packages/cli/package.json`.
  - Automated `npm run release -- patch|minor|major` script (`scripts/release.ts`) and tag-triggered CLI publish workflow.

### Changed
- Promoted **Kilo Gateway** (`kilo`) from `harness_only` to anonymous `direct_api` (`200 RPH` on `:free` models) across router, proxy, stack builder, canary probes, and FB-Eval.
- Upgraded homepage hero cards to `#1 Overall Score`, `#1 Agentic Code`, `#1 Zero-Training`, and `#1 Verified Free`.

### Fixed
- Excluded account/billing errors (`HTTP 401/402/403`) from canary probe uptime calculations so key/credit exhaustion never poisons public model uptime.
- Fixed FB-Eval coding `SyntaxError` failures by filtering Gemini `thought: true` parts, raising coding `maxTokens` (`8192` / `12288` on Gemini), and hardening `extractCodeBlock()` for unclosed or multi-fenced outputs.

## [0.1.0] - 2026-11-24

### Added
- Initial FreeBench leaderboard, 15-provider ingestion pipeline, Epoch ECI / LiveBench / BFCL / Aider Polyglot / SWE-bench Verified scoring, Stack Builder, Compare, Model Pulse, `/api/v1/models`, `/api/v1/route`, `freebench` CLI, and `freebench-mcp`.
