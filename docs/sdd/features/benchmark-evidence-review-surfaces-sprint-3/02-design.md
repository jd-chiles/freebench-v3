# Design: Benchmark evidence review surfaces

Status: Draft

## Data source

Import the immutable `docs/sdd/features/benchmark-evidence-shadow-sprint-2/shadow-run.json` file. It contains the pinned LiveBench 2.0 `20261216` public table export and attribution. This keeps the page deterministic and avoids database access or a new live fetch at page-render time. Refreshing the snapshot is a separate explicit data change.

## View model

Group evidence rows by exact `raw_model_id`, retain their canonical ID and match status, and collect values by the seven known category keys. Do not aggregate categories or derive an overall score. Keep absent category cells absent in the data and render them as “—”; preserve numeric zero.

## UI

Add `/research/benchmark-evidence` as a research page with summary facts, a horizontally scrollable accessible table, a JSON download, and source/license attribution. Add a link from `/research` and an explicit sitemap entry. Use language that separates source results from FreeBench scoring and provider availability.

## Compatibility and trust boundaries

No database, route, model, score, or provider code is changed. The downloaded JSON is the exact snapshot backing the visible table. Source-derived content is rendered as text only. No scripts or embedded HTML are accepted from the CSV.

## Risks

- The pinned snapshot will become stale. The page exposes the release and retrieved time rather than suggesting current results.
- Only 5 of 34 raw model IDs are mapped; unmatched rows remain useful source evidence but cannot be treated as canonical FreeBench model profiles.
- The page is a public-facing code surface once separately deployed; this sprint does not deploy or publish it.
