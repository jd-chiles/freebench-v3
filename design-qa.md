# Design QA: FreeBench research dashboard reference

## Result

**Blocked.** This is a reviewable work-in-progress handoff, not a visual acceptance pass. The six target routes have been rebuilt around the supplied dashboard structure, but rendered comparison still shows visible differences and the production browser smoke reports an unresolved React hydration error.

## Reference and captures

- Source: user attachment `C:/Users/jdchi/Downloads/ChatGPT Image Dec 22, 2026, 12_35_31 PM.png` (1536 × 1024; six browser panels).
- Reference viewport: 490 × 420 CSS px per page panel.
- Captures reviewed: Chromium viewport screenshots for `/models`, `/models/llama-4-maverick`, `/providers`, `/benchmarks`, `/research`, and `/guides` at 490 × 420. They were saved temporarily under `.sdd/tmp-browser-smoke/final-reference/` and are not part of the handoff commit.

## Findings

- [P1] Provider labels in the model table overflow their narrow cells. The current full provider names overlap adjacent table content; the reference uses compact brand labels and marks.
- [P1] The provider listing rows are materially taller than the reference, so fewer providers fit in the same viewport.
- [P2] The research summary cards use more vertical space than the reference. Provider/model brand marks and some chart/detail treatments also differ.
- [P1] Production smoke reports React hydration error #418 on `/providers` at 490 px. It passed isolated development rendering and is not yet reproduced with a clear cause. This remains an unresolved runtime issue.
- Data fidelity constraint: the available local reports do not contain a multi-month benchmark history matching the reference chart, so no historical trend values were fabricated.

## Verification

- `npm run lint`: passed.
- `npm run typecheck`: passed.
- `npm test -- --reporter=dot`: passed, 38 files and 250 tests.
- `npm run build`: passed; 69 pages generated.
- Chromium smoke covered 14 routes at 375, 490, 768, and 1440 px. All 56 route/viewport loads returned successfully and had no horizontal overflow. The home search, provider filter, key menu, and Escape/focus-return checks passed.
- Full browser smoke exited with React error #418 on `/providers` at 490 px after the Chromium route matrix. WebKit did not run because the Chromium phase failed its final runtime-error assertion.
- Isolated development-mode `/providers` at 490 px loaded without a hydration error; this does not clear the production failure.
- `git diff --check` treats existing CRLF line endings as trailing whitespace on Windows; `git -c core.whitespace=cr-at-eol diff --check` is the correct line-ending-aware check for this worktree.

## Next visual pass

Use the same 490 × 420 captures in Codex Cloud. Fix provider label clipping and row density first, then compare the six pages again. Keep this result blocked until the hydration error is resolved and no actionable P0/P1/P2 visual drift remains.
