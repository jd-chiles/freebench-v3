# Benchmark source expansion sprint 4

Status: Draft

## Authorized outcome

Add a reproducible, reviewable BFCL V4 tool-use evidence snapshot to FreeBench as an independent benchmark family, preserving benchmark categories and exact source model labels. This creates better coverage for frontier tool-use models while keeping source results separate from the current FreeBench score and router.

## In scope

- Parse the official Berkeley Function Calling Leaderboard CSV into category-level benchmark evidence.
- Preserve source model IDs and conservative exact configured alias matches.
- Omit the source-provided overall score from FreeBench composite inputs.
- Generate a dated local JSON evidence export and add a research view with attribution, date, coverage, and limitations.
- Add parser/view tests and record SDD verification evidence.

## Out of scope

- Changing production scores, routing, provider eligibility, existing benchmark rows, or model catalog.
- Applying database migrations, deploying, or publishing.
- Claiming BFCL is current to December 2026; its official page reports the latest update as 2026-04-12.
- Treating BFCL scores as comparable to LiveBench categories or combining them into a FreeBench overall score.

## Constraints and existing evidence

The current production score pipeline and LiveBench v1/BFCL existing path remain unchanged. Sprint 2 established additive shadow evidence and a LiveBench 2.0 adapter; Sprint 3 added its public review surface. Official BFCL V4 categories include non-live, live, multi-turn, agentic web search, agentic memory, and format sensitivity. The official leaderboard says its overall score is an unweighted average of subcategories, but FreeBench will retain only the per-category evidence. The published official CSV currently contains 109 model rows and category-level values, with N/A cells for some categories.
