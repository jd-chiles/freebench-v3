# Plan: Production polish

## Release decision

**Hold production promotion.** The public site is reachable. Two reporting APIs can acknowledge failed writes, demo subscriptions can look real, and the evaluation service has recurring failures. The working tree contains unreleased changes. This is the implementation backlog, not a release signoff.

**Capacity estimate** — 10 engineering days plus a hosted observation window. Start external access checks on day 1. Reserve days 9–10 for fixes and repeat checks. If an exit criterion fails, keep the affected item open and record the owner, reproduction and next action.

## Day 1 · Establish a reproducible candidate

- [ ] TASK-001 [REQ-001] Release engineer, P0. Reconcile local and remote main at e44f34f. Inventory the existing router, sync, guide, workflow, dependency and test edits. Include untracked scripts/benchmark-router.ts, lib/sync/result.ts, lib/evals/scheduling.ts and vitest.config.mts with their callers. Review Microsoft/, tracked tsconfig.tsbuildinfo and supabase/.temp separately. Preserve user work. Prove a clean Linux checkout installs and builds. Correct the contradictory 0004 and 0007 claims in freebench-audit/06-release.md against the ledger and evidence. Confirm npm publisher, Supabase target, migration access and capacity evidence with owners.

## Days 2–3 · Stop false confirmations and silent failures

- [ ] TASK-002 [REQ-003] API engineer, P0. In app/api/v1/report-health and report-429 check returned insert and lookup errors. Do not count failed rows or deduplicate an unsuccessful attempt as saved. Handle unavailable storage explicitly. Exercise retry, concurrent duplicates, rate limiting and partial batches. Update components/SnippetPanel.tsx and proxy consumers together.
- [ ] TASK-003 [REQ-003] Product engineer, P0. Align app/api/newsletter and components/NewsletterSignup.tsx. Only confirm and track a live signup after persistence. Distinguish demo, invalid, duplicate, throttled and retryable outcomes. Verify the anonymous upsert against the insert-only policy in 0001 using staging. Preserve subscriber privacy. Confirm a delivery owner and integration before promising weekly mail.
- [ ] TASK-004 [REQ-005] Data engineer, P0. Fix lib/sync/result.ts so failed always exits nonzero. Make partial handling explicit in both sync.yml and both branches of benchmarks.yml. Separate optional source degradation from missing required data. Include counts and last successful update in summaries. Rehearse provider failure, stale benchmarks, persistence errors and revalidation failure.

## Days 4–5 · Restore evaluation coverage and delivery confidence

- [ ] TASK-005 [REQ-005] Evaluation engineer, P0. Reproduce Cloudflare 400/403, Kilo 401 and timeouts with fixtures. Validate request formats, model access, required credentials and pacing; do not probe Pollinations without its API key. Keep scheduled evaluation limited to recurring always-free offerings so paid-only and finite trial-credit access cannot consume account balance. Exercise the pending scheduler through scripts/eval.ts with recent history, alternate offerings, exhausted pools and recovery. Prevent repeated blocked selections from starving other candidates within existing caps. Keep frontier and unscored outputs isolated and preserve per-batch summaries. `--allow-empty` may accept a batch with no eligible candidates, but selected candidates with zero completions must still fail. Show per-provider sweep results.
- [ ] TASK-006 [REQ-001, REQ-006] Release engineer, P0. Validate all eight workflows, shell inputs and permissions. Run scripts/smoke-audit.mjs after the build. Add deterministic browser coverage for critical paths. Exercise tag mismatch, publisher denial, dry run, stale migration SHA and denied revalidation in isolation. Check package contents and provenance configuration before release. No token fallback.

## Days 6–8 · Complete the public experience

- [ ] TASK-007 [REQ-002] Frontend engineer, P1. Walk the discovery, comparison and configuration paths in the matrix. Replace the fixed 15-provider placeholder in components/leaderboard/FilterBar.tsx with count-free copy or actual selectable count. Explain reliability filtering. Fix broken navigation, focus, overflow, stale selection and inconsistent copy found in review. State that Pollinations requires a key and eligible balance, describe upstream privacy boundaries, and do not promise failover after stream output begins. Include keyboard, mobile, slow network and empty data.
- [ ] TASK-008 [REQ-004] Data and content owner, P1. Check the complete sitemap, internal destinations, canonical links, metadata, exports, timestamps and score provenance. Verify whether methodology intentionally resolves to benchmarks. Separate stale, demo, missing and zero values. Validate scheduled freshness and recovery from stale caches.
- [ ] TASK-009 [REQ-002, REQ-006] CLI engineer, P1. Smoke the packed CLI and MCP on declared minimum Node 20 and CI Node 22. Verify config generation and simulated proxy failover. Attribute bundle growth with esbuild and Next build output. Compare against 622.4 kB packed and 157 kB homepage first load. Remove avoidable growth and document residual tradeoffs. Check no secrets enter generated examples or analytics.

## Days 9–10 and observation · Release decision

- [ ] TASK-010 [REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006] Release owner, P0. Depends on TASK-001 through TASK-009. Repeat the matrix from a clean candidate. Require zero unresolved critical or major defects, signed evidence for external dependencies and an identified rollback revision. After release authorization, match Actions, Vercel and public responses to the candidate. Observe 20 standard scheduled evaluations and one complete weekly sweep. Close freebench-audit TASK-004 only with capacity and deployment evidence.

See the [review and verification matrix](04-verification.md) and [release checklist](06-release.md).

## Current implementation status

All ten tasks include checks beyond local code changes. Checkboxes stay open until the full acceptance criteria are met.

| Tasks | Implemented and locally verified | Outstanding |
| --- | --- | --- |
| 001, 006 | Application candidate `0ca763b733b7bb5bcf15c86b7c2891c4eb50b4d2` passed both hosted CI jobs in [run 51160866682](https://github.com/jd-chiles/freebench-v3/actions/runs/51160866682), including typecheck, lint, tests, CLI/MCP on Node 20 and 22, build, browser smoke, and SDD evidence retry unit tests | Publisher identity and production migration authorization/target checks |
| 002, 003 | Write error handling, concurrency, retry and demo behavior with isolated database doubles; a newsletter storage failure leaves the immediate retry available, while successful inserts and duplicates start cooldown; enforce Pollinations credentials in router, probes and generated snippets; browser routes and responsive layouts passed | Staging database policies, newsletter delivery integration and hosted failure injection |
| 004, 005 | Strict scheduled syncs, revalidation errors, per-batch counts and last successful sync timestamp; history-aware selection and cooldown fixtures; Pollinations credentials in full-sync/probe jobs; scheduled evaluation restricted to recurring always-free offerings; `--allow-empty` accepts no-eligible batches but cannot mask zero-completion provider failures | Hosted quota, provider schema and coverage observation |
| 007, 008 | Filter, comparison and newsletter UI changes; count-free provider search and Escape focus return; provider tier, privacy and streaming limits corrected; 66 Chromium/WebKit screenshots across three widths including empty-search recovery and a delayed route; historical FB-Eval entries for models absent from the active catalog remain visible without linking to 404 pages; audit diagnostics identify source pages for broken model links | Full keyboard/accessibility review across all paths, candidate SEO crawl and fresh live exports and all provider destinations |
| 009, 010 | CLI size reduction; Node 22 release gates and Node 20 minimum-version CLI/MCP/package CI job; hosted clean CI | Production capacity, approved deployment, rollback evidence and live observation |



