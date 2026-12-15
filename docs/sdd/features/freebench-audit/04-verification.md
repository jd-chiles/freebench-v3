# Verification

- REQ-001: Compare `git ls-remote origin refs/heads/main` with HEAD and review status.
- REQ-002: Exercise router eligibility, retry and fallback fixtures.
- REQ-003: Compare success, quality and p95 latency on paired staging fixtures.
- REQ-004: Run benchmarks, rollup, scoring and cohort checks.
- REQ-005: Run reference eval and isolated SQL publication cases.
- REQ-006: Verify workflow definitions and staging failure scenarios.
- REQ-007: Record staging rehearsal, target ref and migration run URL.
- REQ-008: Verify docs against workflow and project metadata.
- REQ-009: Run tests, lint, typecheck, build and confirm CI SHA.
- REQ-010: Record size, egress and compute headroom before hosted changes.

The offline router benchmark reports planning latency and catalog-score behavior against a snapshot SHA. It validates route selection and filters without provider calls. It does not satisfy live inference quality, success-rate, or p95 latency measurements; collect those in an approved staging replay with pinned prompts and endpoints.
