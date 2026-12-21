# Requirements: Benchmark evidence model and shadow pipeline

Status: Draft

- `REQ-001`: The new evidence representation must preserve provenance and version identity without breaking legacy benchmark scores.
  - Acceptance: a new evidence type and additive migration support evaluator, benchmark family/version, category/metric, raw model ID, optional canonical ID and match state, score/unit, source URL, publication/retrieval times, and protocol metadata; existing tables and score contracts are untouched.
- `REQ-002`: The LiveBench 2.0 adapter must ingest the pinned public `20261216` category table deterministically.
  - Acceptance: parser validates headers and release, preserves valid 0–100 values including zero, omits blank/`n/a` values as missing, assigns source/evaluator/version/category/provenance, and has fixtures for malformed/empty/duplicate input.
- `REQ-003`: Model matching must not fabricate identity.
  - Acceptance: exact configured aliases map to canonical IDs; unmatched or ambiguous raw names remain in the export with explicit match status and do not enter mapped score summaries.
- `REQ-004`: The shadow pipeline must produce reproducible category-level results and evidence decomposition while leaving the current overall composite and routing unchanged.
  - Acceptance: output is deterministic for fixed source data/release; reports category score, source/family/release, coverage count, and match status; no new FreeBench overall weights are introduced.
- `REQ-005`: Evidence access and ingestion must be safe and additive.
  - Acceptance: migration enables RLS and permits only public reads plus service-role writes; adapter performs bounded public GETs only; CLI performs no database writes or provider inference; attribution is included in exports.
- `REQ-006`: Sprint changes must preserve unrelated workspace edits and pass focused verification.
  - Acceptance: no existing dirty file is overwritten; focused tests, lint, typecheck, local shadow CLI, and SDD complete check pass; no production migration is applied.
