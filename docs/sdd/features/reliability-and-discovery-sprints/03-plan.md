# Plan: FreeBench reliability and discovery sprints

Status: Complete

## Sprint 1: Router reliability and Hermes first run

- [x] `TASK-001`: Separate candidate planning breadth from request attempt budget; use up to 40 ranked diverse candidates, default to at least six attempts and scale with configured provider count, capped at 32; cap total request time at two minutes [`REQ-001`]
- [x] `TASK-002`: Make Hermes setup provider-agnostic, free-only and based on live catalog discovery; clarify dry-run, request quota, failover and data handling [`REQ-002`, `REQ-006`]

## Sprint 2: Provider catalog operations

- [x] `TASK-003`: Preserve persisted partial sync results and diagnostics, then return nonzero for incomplete runs in the hourly workflow [`REQ-003`]

## Sprint 3: Search discovery

- [x] `TASK-004`: Record a measured Search Console baseline and coverage caveats; verify existing links from homepage and guides into the proxy and task pages; avoid speculative indexing/content changes [`REQ-004`]

## Sprint 4: Version consistency

- [x] `TASK-005`: Audit package, lockfile, CLI and site/API version surfaces; keep the existing package.json SemVer source of truth and run parity regression tests [`REQ-005`]

## Sprint 5: UX journey

- [x] `TASK-006`: Use the observed Hermes startup friction to improve the guide's setup journey and retain the public disposable-file verification step; do not expand analytics collection [`REQ-006`]

## Cross-sprint verification

- [x] `TASK-007`: Run focused behavioral tests, typecheck, lint, diff and SDD gate; record exact evidence without commit or deployment [`REQ-007`]

## Sprint measurement

- Organic discovery: Search Console clicks, impressions, CTR and average position split by branded intent, non-branded intent, landing page, device and country. Current available window: 2026-11-14 through 2026-12-11, 1 click and 5 impressions; the earlier window has a different capture boundary, so it is not a trend comparison.
- Indexing: 150 URLs in the current sitemap snapshot, 4 indexed and 146 not indexed or unknown. Treat this as a coverage investigation, not evidence for mass noindexing.
- Product journey: qualified organic sessions and successful proxy setup actions, reported separately if session joins are unavailable. Preserve existing development-only journey instrumentation.
- Revisit after two settled 28-day Search Console windows and compare matched landing templates before expanding SEO content.

## Exit criteria

All five sprints are complete locally. The targeted behavioral suite, static checks and documentation gates pass. No production changes are made.
