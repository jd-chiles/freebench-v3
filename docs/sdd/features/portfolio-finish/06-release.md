# Release record

Status: Draft

The six target screens are implemented locally. The focused tests (43), full tests (235), TypeScript, lint, build, and Chromium checks passed. The maintained browser smoke now covers all six portfolio routes plus the original tools at 375, 768, and 1440 px. Keyboard focus reaches the Models search field and the scrollable results table has an accessible name. Chromium also passed a 200% CSS zoom reflow check at 768 and 1440 px; this does not replace browser UI zoom verification.

WebKit launch is blocked by missing host libraries. Installation was attempted with the required permission boundary, but this environment has no sudo and denies direct apt access. TASK-007 remains open until WebKit and the remaining accessibility checks are verified. No deployment was performed.

The [portfolio review sheet](../../../portfolio-review/index.html) contains current desktop and phone captures in the reference order, plus [before/after annotations and a walkthrough](../../../portfolio-review/README.md). The user-supplied reference is not stored as a repository asset, so the planned overlay comparison remains open.
