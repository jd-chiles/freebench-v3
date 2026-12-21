# Design: Benchmark evidence model and shadow pipeline

Status: Draft

## Current system

Legacy benchmark rows use a fixed `benchmark_scores` schema and unique key `(canonical_id, source, metric_key)`. The scorer consumes fixed columns and computes the current ECI/LiveBench v1/BFCL composite; `scripts/sync.ts` materializes it to model fields and the router/API consume those fields. The current `v_leaderboard_models` view intentionally requires at least one active provider. Existing `scripts/sync.ts` and `lib/supabase/types.ts` contain unrelated uncommitted user edits and will not be edited by this sprint.

LiveBench 2.0 has a distinct score model and release stream. Its official page provides date-pinned `table.csv` and category metadata; the 2026-12-16 table has model IDs and seven category values. We preserve those category cells directly and do not derive or import LiveBench's own overall score as the FreeBench composite.

## Proposed change

1. **Evidence record contract:** Add `lib/benchmarks/shadow-evidence.ts` with typed source provenance, benchmark family/version/category, raw and canonical model identifiers, match status, metric, score/unit, source URL, dates, and protocol metadata.
2. **Additive database schema:** Add `supabase/migrations/0008_benchmark_evidence.sql` with `benchmark_evidence`. Use a deterministic natural uniqueness key per source/release/raw model/metric and a nullable canonical ID that is deliberately not a foreign key to provider-bound `models`; use source provenance checks, RLS, public select, and service-role write access. The migration is authored only, not applied.
3. **Pinned source adapter:** Add a LiveBench 2.0 parser/fetcher under `lib/benchmarks/shadow/livebench2.ts`, pinned to `20261216`; use the official release data URL, `csv-parse`, and the shared bounded HTTP helper. Attribution is included in export metadata.
4. **Conservative model mapping:** Resolve with existing `normalizeModelId`. Preserve all raw rows; only `matched=true` records contribute to mapped category summaries. Do not use fuzzy family-based merges.
5. **Shadow scorer and CLI:** Add a pure category scorer that averages at most one result per `(canonical model, benchmark family, release, category)`, returns category coverage and evidence IDs, and never computes an overall score. Add `scripts/shadow-benchmark.ts` and `bench:shadow` to fetch and print a compact result or JSON export; no database client is used.

## Interfaces, data, and trust boundaries

The source table and HTTP payload are untrusted data. Enforce a response size/time bound through the existing helper, validate headers and scores, and do not execute or interpret content. The CLI only makes public GET requests to the pinned LiveBench data URL. Evidence fields are public benchmark facts; no credentials, provider prompts, transcripts, or user data are stored. Export metadata credits `LiveBench 2.0` and links to `https://livebench.ai/` under the source's stated CC BY 4.0 results terms.

## Compatibility and migration

No legacy table, model score column, route, API contract, leaderboard page, or router behavior changes. The new migration is additive and remains unapplied. The new shadow CLI is opt-in. A later sprint can add more source adapters and a benchmark catalog read surface after reviewing this evidence model.

## Risks and decisions requiring approval

- The selected release is fixed and becomes stale; updating it requires a new explicit release tag and regression fixture.
- Exact model matching may be low for the current provider alias catalog; unmatched rows are still exported, but cannot be ranked as canonical models.
- LiveBench 2.0 reports per-suite results from one run each; task counts and harness context should remain metadata limitations, not be treated as statistical confidence intervals.
- The new table's public-read policy is for public source results only. Do not insert private eval data into it.
- Overall category weights and any public score/rank transition require a separate decision after multi-source coverage/sensitivity evidence exists.
