# Change log: Benchmark evidence model and shadow pipeline

## 2026-12-20

- Added provenance-aware benchmark evidence validation and an additive, unapplied `benchmark_evidence` migration with public read and service-role write policy.
- Added a release-pinned LiveBench 2.0 adapter for `20261216`, including CSV validation, valid zero preservation, missing-cell omission, duplicate conflict detection, timeout, and 2 MiB response cap.
- Added conservative normalization, an opt-in local shadow CLI, and category-level family aggregation with no overall score.
- Captured the public release as `shadow-run.json`: 238 populated evidence rows, seven categories, 5 mapped canonical models, and 29 unmatched raw model IDs.
- Added parser and scorer tests. Did not modify legacy scores, public API, leaderboard, routing, or database state.
