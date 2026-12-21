# Plan: BFCL V4 tool-use evidence

Status: Draft

- [x] `TASK-001`: Implement strict BFCL category CSV parser and bounded official fetcher. [`REQ-001`, `REQ-004`]
- [x] `TASK-002`: Add opt-in CLI source selection, exact alias mapping, and frozen BFCL JSON snapshot. [`REQ-002`, `REQ-003`, `REQ-004`]
- [x] `TASK-003`: Add a separate research view and research index link with attribution and freshness disclosure. [`REQ-003`, `REQ-004`]
- [x] `TASK-004`: Add parser and view coverage tests; run full verification suite. [`REQ-001`, `REQ-002`, `REQ-005`]
- [x] `TASK-005`: Review scope, record exact evidence, complete SDD gate; do not deploy or apply production changes. [`REQ-003`, `REQ-004`, `REQ-005`]

## Deliverables

- `lib/benchmarks/shadow/bfcl-v4.ts`
- `lib/research/bfcl-evidence-view.ts`
- `scripts/shadow-benchmark.ts` source selection
- `docs/sdd/features/benchmark-source-expansion-sprint-4/bfcl-run.json`
- `app/research/benchmark-evidence/bfcl/page.tsx` and route/data links
- parser and research-view tests

## Rollout boundary

End with a reproducible local snapshot and reviewable source page. No deployment, migration application, production score switch, or router behavior change.
