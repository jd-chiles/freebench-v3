# Plan: Benchmark evidence review surfaces

Status: Draft

- [x] `TASK-001`: Add deterministic transformation from evidence export to raw-model category rows. [`REQ-001`, `REQ-002`, `REQ-005`]
- [x] `TASK-002`: Add a responsive, accessible research page with date, coverage, results, attribution, and JSON download. [`REQ-001`, `REQ-002`, `REQ-003`, `REQ-004`]
- [x] `TASK-003`: Link the page from the research index and sitemap, keeping it separate from existing benchmark rankings. [`REQ-003`, `REQ-004`]
- [x] `TASK-004`: Add transformation tests and run relevant tests, typecheck, lint, and SDD gates. [`REQ-005`]
- [x] `TASK-005`: Review scope/diff; confirm no score, router, provider, database, or unrelated dirty-file changes. [`REQ-004`, `REQ-005`]

## Deliverables

- `lib/research/livebench2-evidence-view.ts`
- `app/research/benchmark-evidence/page.tsx`
- `tests/livebench2-evidence-view.test.ts`
- Research index and sitemap links.

## Rollout boundary

Local code and static evidence only. Deployment and production publication are outside this sprint.
