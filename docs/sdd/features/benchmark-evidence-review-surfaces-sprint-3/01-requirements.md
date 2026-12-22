# Requirements: Benchmark evidence review surfaces

Status: Draft

- `REQ-001`: Readers can inspect the pinned LiveBench 2.0 category results by raw model identity.
  - Acceptance: all raw model IDs and populated category values from the frozen export are displayed; valid zero remains visible and missing values are shown as unavailable.
- `REQ-002`: Readers can distinguish evidence identity and FreeBench model matching.
  - Acceptance: each row shows matched/unmatched state; matched rows identify the canonical ID; unmatched rows remain visible and are not described as FreeBench catalog/routing entries.
- `REQ-003`: The source, snapshot and attribution are clear and the underlying export is accessible.
  - Acceptance: page identifies release and retrieval time, links the official source, includes CC BY 4.0 attribution, and links a downloadable JSON export.
- `REQ-004`: The page stays separate from production score and route semantics.
  - Acceptance: no legacy score, public leaderboard, provider/catalog, API, router, database, or migration behavior changes; copy states these are source results, not a FreeBench composite.
- `REQ-005`: Evidence view transformation is deterministic and tested.
  - Acceptance: tests cover grouping, category coverage, zero, missing cells, and unmatched IDs; typecheck, lint, relevant tests, and SDD completion gate pass.
