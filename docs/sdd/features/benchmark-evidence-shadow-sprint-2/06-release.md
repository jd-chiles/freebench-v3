# Release record: Benchmark evidence model and shadow pipeline

Status: Ready

## Observable change

Added an opt-in local evidence export for the pinned LiveBench 2.0 `20261216` release, plus the data contract and unapplied migration needed for future evidence storage. The export contains 238 category observations across seven categories. Existing FreeBench score and route behavior is unchanged.

## Requirement and evidence summary

- `REQ-001`: Evidence type and additive migration preserve benchmark provenance and version identity; see `lib/benchmarks/shadow-evidence.ts` and `supabase/migrations/0008_benchmark_evidence.sql`.
- `REQ-002`: Live adapter parses the pinned CSV and preserves zero while omitting blank/`n/a`; parser tests and the live export are in `tests/livebench2.test.ts` and `shadow-run.json`.
- `REQ-003`: Existing configured normalization is used; 5 raw model IDs map and 29 remain explicitly unmatched in the observed release.
- `REQ-004`: `computeShadowCategoryScores` emits category-only results and does not calculate an overall score; scorer tests are in `tests/shadow-benchmark.test.ts`.
- `REQ-005`: CLI performs a public GET and local file/stdout output. Migration was not applied. CSV is capped at 2 MiB and fetch timeout is 20 seconds.
- `REQ-006`: Focused tests, typecheck, lint, live CLI, diff check, and SDD gate were run; exact commands are captured in `.sdd/evidence/benchmark-evidence-shadow-sprint-2.jsonl`.

## Compatibility, configuration, security, and migration notes

- `npm run bench:shadow -- --json --output <path>` is opt-in; it needs no provider key or database credentials.
- Exports credit LiveBench 2.0 and link its CC BY 4.0 source.
- Migration `0008_benchmark_evidence.sql` is additive and remains unapplied.
- No public leaderboard, score materialization, API, UI, or router changes are included.

## Limitations

- The 29 unmatched raw IDs are retained but excluded from canonical category summaries; no model aliases were invented.
- This pilot has one benchmark family, so its category output is evidence display, not a validated multi-benchmark composite.
- The LiveBench source reports single-run suite results; this sprint does not claim statistical confidence or reproduce benchmark tasks.
- Database migration syntax/policies were reviewed in source only; no live database migration was attempted.
