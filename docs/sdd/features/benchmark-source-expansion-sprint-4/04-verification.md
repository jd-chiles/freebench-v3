# Verification plan: Benchmark evidence source expansion sprint 4

Status: Passed

- `REQ-001`: `npm test` passed (36 files, 235 tests); BFCL parser covers category values, N/A, zero, schema failures, malformed/out-of-range values, and duplicate conflicts.
- `REQ-002`: Collision-aware BFCL mapping preserved 109 raw labels; 10 mapped canonical IDs, 12 ambiguous raw IDs and 87 unmatched raw IDs. FC/Prompt aliases that collapse to one canonical ID remain ambiguous.
- `REQ-003`: Official CSV fetch exported 2,696 observations across 26 categories; generated snapshot contains the source URL, attribution, official update date, retrieval timestamp, and freshness limitation. Next production build generated `/research/benchmark-evidence/bfcl` and `/research/benchmark-evidence/bfcl/data`.
- `REQ-004`: Only BFCL category values are exported to category shadow scoring; no `Overall Acc`, rank, cost or latency evidence row exists. No production score materialization, model catalog, provider eligibility, or router file was changed.
- `REQ-005`: `npm run typecheck`, `npm run lint -- --no-cache`, and `npm run build` all passed. SDD evidence records contain exact commands and results.

## Commands and observed outcomes

- `npm test` — passed, 36 test files and 235 tests.
- `npm run typecheck` — passed.
- `npm run lint -- --no-cache` — passed.
- `npm run build` — passed; generated both BFCL research routes.
- `npm run bench:shadow -- --source bfcl --json --output docs/sdd/features/benchmark-source-expansion-sprint-4/bfcl-run.json` — passed; 2,696 observations from 109 labels.
- `git diff --check` — passed.
