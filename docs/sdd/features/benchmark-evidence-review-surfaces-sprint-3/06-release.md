# Release record: Benchmark evidence review surfaces

Status: Ready

## Observable change

Added `/research/benchmark-evidence`, a dated LiveBench 2.0 category-results review page with 34 raw source model IDs, 5 matched canonical IDs, 29 unmatched IDs, and a JSON download of the exact backing snapshot. It does not present an overall FreeBench score.

## Requirement and evidence summary

- `REQ-001`: The page renders the populated seven-category data by raw source model ID; zero is preserved and missing values show as a dash.
- `REQ-002`: Match state and canonical ID are displayed separately; unmatched raw IDs remain on the page.
- `REQ-003`: Release, retrieval time, official source URL, CC BY 4.0 attribution, and download are visible.
- `REQ-004`: No score/routing/database/provider behavior changed; only the separate research page and its download route were added.
- `REQ-005`: Three view-model tests, TypeScript typecheck, ESLint, and production build passed. Exact evidence is in `.sdd/evidence/benchmark-evidence-review-surfaces-sprint-3.jsonl`.

## Compatibility, configuration, security, and migration notes

- Page data comes from the pinned static Sprint 2 export; rendering makes no external request and requires no credentials.
- `/research/benchmark-evidence/data` returns the same JSON snapshot with a download filename and cache headers.
- No migration was applied and no deployment was performed.

## Limitations

- The source snapshot is dated 2026-12-16 and is not a live leaderboard.
- One benchmark family is available; values are not normalized or combined into an overall FreeBench score.
- Unmatched rows are benchmark source identities only and do not imply provider access or routeability.
