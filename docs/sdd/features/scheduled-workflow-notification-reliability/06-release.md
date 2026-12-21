# Release record: Scheduled workflow notification reliability

Status: Ready

## Observable change

Recent Actions history showed 23 failures in 32 hourly sync runs, 22 failures in 23 six-hourly FB-Eval runs, and 11 failures in 17 benchmark sync runs among the 100 most recent scheduled runs. Regular push CI runs inspected were successful. The recurring red runs came from scheduled integration outcomes: sync/bench jobs used strict partial handling, and evaluation jobs exited 1 after recording zero-completion batches caused by provider 429/403/402/timeouts.

Scheduled jobs now record and summarize routine partial or aborted provider outcomes without turning them into failed GitHub Actions runs. Unexpected thrown errors and sync status `failed` remain nonzero; manual dispatch of strict operations remains strict.

## Requirement and evidence summary

- `REQ-001`: Schedule/manual branching removes `--fail-on-partial` only from scheduled sync/benchmark runs. Actual status `failed` remains fatal in `scripts/sync.ts`.
- `REQ-002`: Scheduled FB-Eval and sweep commands pass `--allow-empty`; aborted attempts are still persisted and summarized. Manual invocations remain strict by default.
- `REQ-003`: No job-level `continue-on-error` was added. Setup, input, database, persistence, and unexpected exceptions still fail.
- `REQ-004`: 22 eval/sync outcome tests, full suite of 242 tests, typecheck, lint, YAML parsing, and diff check passed. Exact evidence is in `.sdd/evidence/scheduled-workflow-notification-reliability.jsonl`.

## Compatibility, configuration, security, and migration notes

- No GitHub notification preference, webhook, secret, provider configuration, production data, or remote workflow was changed.
- This is a local workflow/code patch; the fix takes effect after it is committed and merged to `main`.

## Limitations

- Provider outage and billing alerts still appear in run summaries and existing Slack degradation alerts; only their classification as GitHub Actions failure is changed.
- Remote scheduled runs were not dispatched or rerun during verification.


## Review follow-up (2026-12-21)

PR review identified that an ISR revalidation exception was logged as an orchestrator error but could still be classified as `partial` after provider successes. The follow-up feature `scheduled-sync-orchestration-failure-guard` now classifies any orchestrator error as `failed`, preserving the intended hard-failure boundary while leaving provider-only partial runs tolerant.
