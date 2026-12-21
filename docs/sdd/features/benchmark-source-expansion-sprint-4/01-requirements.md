# Requirements: Benchmark source expansion sprint 4

Status: Draft

- `REQ-001`: Parse the official BFCL V4 CSV into validated evidence records using the source's category columns and percentage scale.
  - Acceptance: Populated category cells become separate evidence rows; N/A cells are omitted; zero is preserved; malformed scores, duplicate conflicts, missing columns, and oversized payloads fail clearly.
- `REQ-002`: Preserve the BFCL source model label and conservative match status without fuzzy matching.
  - Acceptance: All source models remain in the export; only configured aliases become matched canonical IDs.
- `REQ-003`: Make the BFCL evidence separately reviewable and attributable.
  - Acceptance: A generated snapshot and research view identify source, release/update date, category values, model-match coverage, retrieval time, and freshness limitation.
- `REQ-004`: Keep the source-provided aggregate separate from FreeBench composite calculations.
  - Acceptance: No BFCL overall score enters shadow category scoring, legacy score materialization, public leaderboard ranking, or routing.
- `REQ-005`: Verify parsing, source-to-view coverage, and repository build quality.
  - Acceptance: Focused tests, full test suite, typecheck, lint, build, and SDD complete gate pass; exact commands and outcomes are recorded.
