# Verification plan: FreeBench reliability and discovery sprints

Status: Passed

| Requirement | Behavioral check |
| --- | --- |
| REQ-001 | `npx vitest run tests/proxy.test.ts tests/router-v2.test.ts`; verifies broad diverse candidates, bounded request deadline and existing explicit attempt-budget behavior. |
| REQ-002 | `npx vitest run tests/proxy.test.ts`; verifies provider-agnostic Hermes dry-run and live local proxy commands. |
| REQ-003 | `npx vitest run tests/sync-result.test.ts`; verifies strict partial/failed exit policy; workflow command includes `--fail-on-partial`. |
| REQ-004 | `npx vitest run tests/seo-discovery.test.ts`; verifies sitemap destinations, canonical URLs and indexing-safe discovery behavior. Search Console coverage boundaries and KPIs are recorded in the sprint plan. |
| REQ-005 | `npx vitest run tests/versioning.test.ts`; verifies SemVer and package/lockfile/CLI/changelog parity. |
| REQ-006 | Hermes guide assertions in `tests/proxy.test.ts`; verifies live first-run command and file-read validation without adding analytics collection. |
| REQ-007 | Focused 45-test suite, ESLint on changed TypeScript files, `npx tsc --noEmit`, `git diff --check`, scoped diff/status review and SDD complete gate. |

No live inference, provider key update, production mutation, deployment, push or commit was performed during verification.
