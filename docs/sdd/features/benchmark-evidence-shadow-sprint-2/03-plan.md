# Plan: Benchmark evidence model and shadow pipeline

Status: Draft

- [x] `TASK-001`: Implement shared shadow evidence types and schema validation. [`REQ-001`, `REQ-005`]
- [x] `TASK-002`: Add the additive evidence migration with deterministic uniqueness, nullable model mapping, RLS, and no production application. [`REQ-001`, `REQ-005`]
- [x] `TASK-003`: Implement LiveBench 2.0 `20261216` fetch and CSV parsing with source metadata and proper handling of zero/missing/invalid values. [`REQ-002`, `REQ-005`]
- [x] `TASK-004`: Implement conservative alias mapping and pure category-level shadow scoring/export. [`REQ-003`, `REQ-004`]
- [x] `TASK-005`: Add opt-in local CLI and npm script; confirm it performs public GET only and has no DB/provider side effects. [`REQ-004`, `REQ-005`]
- [x] `TASK-006`: Add focused parser/scoring tests and run typecheck, lint, focused tests, and SDD gate. [`REQ-002`, `REQ-003`, `REQ-004`, `REQ-006`]
- [x] `TASK-007`: Review diff against pre-existing dirty files; record evidence and limitations; do not apply migration or change production scores/routes. [`REQ-005`, `REQ-006`]

## Deliverables

- `lib/benchmarks/shadow-evidence.ts`
- `lib/benchmarks/shadow/livebench2.ts`
- `lib/scoring/shadow-benchmark.ts`
- `scripts/shadow-benchmark.ts`
- `supabase/migrations/0008_benchmark_evidence.sql`
- `tests/livebench2.test.ts`
- `tests/shadow-benchmark.test.ts`
- `docs/sdd/features/benchmark-evidence-shadow-sprint-2/shadow-run.md`

## Rollout boundary

The sprint ends with a reproducible local shadow output and an unapplied additive migration. Public model catalog/UI, existing production score materialization, routing, and public ranking stay unchanged.
