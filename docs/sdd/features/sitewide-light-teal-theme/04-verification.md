# Verification plan: reference-matched FreeBench dashboard

Status: Implementation in progress

## Reference and viewport

- Source: user attachment `C:/Users/jdchi/Downloads/ChatGPT Image Dec 22, 2026, 12_35_31 PM.png` (1536×1024 px; six page frames in one collage).
- Primary comparison viewport: 490×420 CSS px, matching the approximate webpage panel dimensions inside the supplied collage.
- Responsive viewports: 375×900, 768×900, and 1440×900 CSS px; all controls and page actions remain accessible, with horizontal scrolling limited to labelled data tables where needed.
- Compare the six routes `/models`, `/models/llama-4-maverick`, `/providers`, `/benchmarks`, `/research`, and `/guides` with the same available seed state. The reference's Llama 3.1 8B listing is not in the current catalog, so use the existing Llama 4 Maverick listing to verify the same model-detail composition without inventing catalog data. Capture full-page screenshots at all widths and viewport screenshots at 490×420.

## Acceptance checks

- `REQ-001`: Shared brand lockup/header, active nav underline, page title rhythm, pale contour placement, panel geometry, dense table/chip styling, and page-specific information hierarchy match the source on all six routes. Screenshot review has no actionable P0/P1/P2 drift.
- `REQ-002`: Use keyboard navigation and 390px viewport on reference pages and one existing router page. Verify focus rings, readable contrast, non-clipped controls, and table region scrolling.
- `REQ-003`: Verify model search/task/provider/tier/context filters and sort, provider search/status rows, detail compare action and score chart labels, benchmark category control and score bars, research archive search, guide task/provider controls, and route navigation.
- Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, and browser smoke after implementation. Record exact command outcomes with `.sdd/bin/agentic_sdd.py record`.
- Inspect the final `git diff --check`, `git status`, and scoped diff. Keep the final design QA artifact at repository-root `design-qa.md` and set `final result` to `passed` only after visual comparison is complete.

## Current evidence

- Chromium captured the six reference routes at 490×420. The captures were reviewed locally and exposed remaining provider-label overflow, taller provider rows, and oversized research summary cards. The temporary captures are not committed.
- The production browser smoke loaded all 14 routes at 375, 490, 768, and 1440 px with no horizontal overflow. It then failed its runtime-error assertion on React hydration error #418 at `/providers` and 490 px; WebKit was not reached.
- A separate development-mode `/providers` load did not reproduce the hydration failure. Cause remains unknown; do not mark REQ-001 or the visual QA as passed.
- `npm run lint`, `npm run typecheck`, `npm test -- --reporter=dot` (250 tests), and `npm run build` (69 generated pages) passed before this handoff checkpoint.
- Data limitation: the local benchmark evidence does not include a multi-month score history matching the reference chart. No trend values were invented.
