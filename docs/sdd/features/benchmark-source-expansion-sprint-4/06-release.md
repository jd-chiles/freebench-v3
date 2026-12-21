# Release record: Benchmark source expansion sprint 4

Status: Ready

## Observable change

FreeBench has a reproducible BFCL V4 adapter and review page at `/research/benchmark-evidence/bfcl`, plus an exact JSON evidence endpoint at `/research/benchmark-evidence/bfcl/data`. The existing LiveBench evidence page remains separate.

## Requirement and evidence summary

`REQ-001` through `REQ-005` are implemented. The frozen source capture has 2,696 observations, 109 raw model labels, and 26 category metrics. Of these, 10 canonical IDs match, 12 raw labels are ambiguous, and 87 are unmatched. All source labels and category observations remain available in the export.

Full Vitest (36 files, 235 tests), typecheck, ESLint, and production build passed. The SDD evidence JSONL records the commands and outcomes.

## Compatibility, configuration, security, and migration notes

The adapter performs a bounded public GET and parses data without executing it. No new database migration, secrets, production score changes, routeable-model changes, or router behavior are introduced. Existing default `bench:shadow` behavior remains LiveBench 2.0; BFCL is opt-in with `--source bfcl`.

## Limitations

BFCL's official page reports its last update as April 12, 2026. FC and Prompt variants that map to the same FreeBench alias are shown as ambiguous. Format sensitivity values are displayed with BFCL's reported values but are not comparable to accuracy categories. This source is not combined into a public FreeBench overall score. Deployment and public promotion remain outside this sprint.
