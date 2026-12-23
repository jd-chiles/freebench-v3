# Verification plan: Correct free inference tier classifications

Status: Complete

| Requirement | Behavioral check | Evidence |
| --- | --- | --- |
| REQ-001 | Verify configured Mistral is `paid_only`, Cohere is `trial_credit`, and stale Google values resolve to unknown. | `tests/wave2-features.test.ts` |
| REQ-002 | Verify paid-only rows are excluded by `always_free=1` and Mistral is not polled by the recurring-free poller registry. | `tests/router-v2.test.ts`, `tests/providers.test.ts`, migration `0009_provider_tier_classification.sql` |
| REQ-003 | Build provider pages and badges with paid-only and trial labels. | `npm run build`, full tests |
| REQ-004 | Verify stale persisted Google limits are not surfaced. | `tests/wave2-features.test.ts` |

Commands executed:

- `npm test -- --run tests/wave2-features.test.ts tests/providers.test.ts tests/router-v2.test.ts`
- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run build`
- `git diff --check`

The build and check output is recorded in `.sdd/evidence/free-tier-classification.jsonl`. Production migration was not run.
