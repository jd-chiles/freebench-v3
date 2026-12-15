# Requirements: Workflow reliability

- REQ-001: Scheduled evaluation should prefer healthy alternatives within existing model and time ceilings. Preserve failure on zero completions and explicit manual selection.
- REQ-002: CI must catch offline evaluation and CLI packaging regressions before release. Remove interactive npm authentication from release automation.
- REQ-003: Document observed failures, outstanding dependencies, operational checks and verification limits.
- REQ-004: Resolve npm audit findings while retaining application, CLI and test behavior.
