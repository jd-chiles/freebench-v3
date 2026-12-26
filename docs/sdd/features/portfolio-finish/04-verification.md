# Verification plan
REQ-001: inspect target routes at 375, 768, 1200 and 1440 px and check nav transitions to dark tools. REQ-002: query, filter, sort, reload and open detail. REQ-003: compare action, copy, free/trial labels, dates, stale and missing evidence. REQ-004: confirm ranking labels and unavailable cohort; verify Research values against the bundled edition. REQ-005: follow guide and copy an example. REQ-006: browser smoke at Chromium and WebKit at 375, 768 and 1440 px, keyboard, focus, no page overflow. REQ-007: run existing tests and inspect metadata and unchanged route behavior.

Commands:
```sh
npm test -- tests/ui-display.test.ts tests/seo-discovery.test.ts tests/seo-providers.test.ts tests/seo-guides.test.ts tests/research.test.ts tests/benchmarks.test.ts
npm run typecheck
npm run lint
npm test
npm run build
node scripts/smoke-audit.mjs --browser
git diff --check
```
