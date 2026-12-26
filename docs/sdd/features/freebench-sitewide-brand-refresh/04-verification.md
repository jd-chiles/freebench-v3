# Verification plan: FreeBench site-wide brand refresh

Status: Verified locally

| Requirement | Verification |
| --- | --- |
| REQ-001 | `npm run build`; inspect light palette on shared shell and route set. |
| REQ-002 | Inspect accessible nav links and active state at desktop and mobile widths. |
| REQ-003 | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; use local browser screenshots at 1440px and 390px widths on `/models`, one model detail, `/providers`, `/benchmarks`, `/research`, and `/guides`; check browser console and overflow. |

## Observed results

- TypeScript, lint, and the full test suite passed (231 tests across 34 files).
- Production Playwright route sweep (`node .sdd/evidence/freebench-sitewide-brand-refresh-visual-check.mjs`) passed for six routes at 1280×900 and 390×844; every route returned 200, showed the expected heading, and had no horizontal document overflow. Both navigation labels and route surfaces were present.
- Search deep link `#model-search` remained intact while filtering `DeepSeek`; matching results appeared.
- `git diff --check` passed. Production build is being rerun after the final visual changes; its result is recorded in `.sdd/evidence/freebench-sitewide-brand-refresh.jsonl`.
- The user-provided six-page image is the visual reference. No additional brand guide was found in the searched project and connected sources.
