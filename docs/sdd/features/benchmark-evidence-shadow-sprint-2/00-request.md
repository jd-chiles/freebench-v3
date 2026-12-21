# Benchmark evidence model and shadow pipeline

Status: Draft

## Authorized outcome

Implement an additive, provenance-aware benchmark evidence schema and a local shadow pipeline that ingests the dated public LiveBench 2.0 release, resolves model aliases conservatively, and exports category-level evidence without changing current public scores or routing.

## In scope

- Add a new evidence record type that preserves source, evaluator, family, release, category, raw model ID, optional canonical mapping, score/unit, source URL, timestamps, and protocol metadata.
- Add an additive Supabase migration for the evidence table with idempotent row identity and public-read/service-write access controls; do not apply it to any database.
- Add a pinned LiveBench 2.0 release adapter for its public table CSV.
- Add deterministic normalization/mapping and category-level shadow output; retain unmatched model rows with explicit status.
- Add focused tests and a local CLI command to inspect/export the shadow result.

## Out of scope

- Modifying `benchmark_scores`, existing LiveBench v1 ingestion, public leaderboard fields/views, router ranking, model selection, or published API behavior.
- Applying migrations, writing to Supabase, running provider inference, spending API credits, or publishing data externally.
- Choosing or publishing FreeBench overall category weights or a new public overall score.
- Auto-merging ambiguous model aliases or presenting the data as independently evaluated by FreeBench.
- LiveCodeBench ingestion in this sprint: the official source's latest documented benchmark release is v6 through April 2025, so it is not the best current frontier-coverage pilot.

## Constraints and existing evidence

- Sprint 1 found that the current public model view requires active provider offerings; the new evidence pipeline must not depend on provider availability.
- Current composite and all existing consumers remain unchanged. Existing workspace edits in `scripts/sync.ts`, `lib/supabase/types.ts`, and other files belong to prior work and must be preserved.
- LiveBench 2.0 publishes release-tagged per-category CSV results and states that leaderboard results are CC BY 4.0; every derived export must credit/link LiveBench.
- The selected first release is `20261216`, a fixed public snapshot. Source data may include zero as a valid score; blank/`n/a` is missing and must remain absent.
- User authorized the sprint, but repository instructions do not authorize database deployment, production changes, external communication, or final public score decisions.
