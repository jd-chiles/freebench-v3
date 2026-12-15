# Requirements: FreeBench reliability and discovery sprints

Status: Approved

## Product requirements

- `REQ-001`: Router candidate breadth and upstream attempt limits must be independently bounded and configurable, with an all-configured-provider default when the eligible pool supports it.
  - Acceptance: deterministic tests show planning includes candidates beyond six; default request attempt budget scales with configured providers up to 32; an explicit limit is honored; total request time is bounded.
- `REQ-002`: The Hermes guide must demonstrate a provider-agnostic, free-only local proxy path with dry-run and live setup, and explain credential discovery and failover behavior accurately.
  - Acceptance: guide regression tests assert no provider pin and a local OpenAI-compatible proxy command.
- `REQ-003`: Scheduled provider sync must exit unsuccessfully when persisted results are partial or failed, preserving available results and diagnostics.
  - Acceptance: success fixture is green; partial/failed status maps to nonzero in strict mode and remains zero in non-strict mode; workflow invokes strict mode.
- `REQ-004`: SEO work must be prioritized from measured Search Console evidence with coverage and sync-window caveats, and preserve crawlable discovery paths to useful product destinations.
  - Acceptance: sprint plan records measurable organic and product-funnel KPIs and coverage caveats; existing sitemap/canonical tests pass; no blanket noindex is added from unknown coverage.
- `REQ-005`: Website and GitHub version surfaces must derive from one canonical SemVer value.
  - Acceptance: existing parity checks prove package, lockfile, CLI package, changelog and displayed version agree.
- `REQ-006`: UX work must address evidenced first-run friction and define an observable completion check.
  - Acceptance: Hermes guide includes a disposable file-read verification and provider failover check; journey instrumentation remains unchanged.
- `REQ-007`: Sprint execution must be reviewable, tested and documented without external release actions.
  - Acceptance: SDD requirements, plan, tests and evidence align; no provider key update, commit, push or deployment occurs.
