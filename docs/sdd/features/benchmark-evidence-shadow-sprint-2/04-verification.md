# Verification plan: Benchmark evidence model and shadow pipeline

Status: Complete

| Requirement | Verification |
| --- | --- |
| `REQ-001` | TypeScript schema validates provenance, version/category identity, matching, score/unit, URL, timestamps, and metadata. Reviewed the additive migration's unique natural key and confirmed canonical IDs have no foreign key to provider-bound `models`; legacy score schemas were untouched. |
| `REQ-002` | `npm run test -- tests/livebench2.test.ts tests/shadow-benchmark.test.ts` passed 8 tests covering header-only input, quoted CSV, zero/missing cells, duplicate handling, invalid score/date, and category aggregation. Live pinned export contains 238 populated rows in seven categories. |
| `REQ-003` | Live run matched 5 raw model IDs through configured normalization and retained 29 unmatched IDs. Scorer tests verify unmatched records do not enter summaries. |
| `REQ-004` | Scorer tests verify category output, family de-duplication, conflict rejection, and absence of an overall score. Full export is `shadow-run.json`. |
| `REQ-005` | Reviewed public GET-only CLI imports, 20-second shared timeout, and 2 MiB adapter cap. Migration has RLS, public SELECT, and service-role writes; CLI ran without database/provider access. Migration was not applied. |
| `REQ-006` | Focused Vitest, `npm run typecheck`, `npm run lint -- --no-cache`, live `bench:shadow` export, and `git diff --check` passed. Existing dirty files were left untouched. |

Exact command evidence is recorded in `.sdd/evidence/benchmark-evidence-shadow-sprint-2.jsonl`. Migration application and production verification are explicitly excluded.
