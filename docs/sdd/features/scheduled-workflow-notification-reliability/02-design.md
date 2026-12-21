# Design: Scheduled workflow notification reliability

Status: Draft

## Current failure pattern

Hourly sync and 12-hour benchmark sync call `scripts/sync.ts --fail-on-partial`. The script intentionally marks partial provider or benchmark outcomes as nonzero in strict mode. Recent run logs show routine provider probe 401/402/403 and nine degradation alerts, while catalogs still synchronized. Scheduled FB-Eval runs fail when all selected candidates abort on provider-side 429/403/402/timeouts even though aborted runs are written to Supabase and summarized.

## Change

- Keep strict sync behavior for `workflow_dispatch`; scheduled invocations omit `--fail-on-partial`. The sync script still fails for a `failed` run and stores partial/warning details.
- Add an explicit `--allow-empty` flag to eval CLI. Only when present, an `aborted` run (candidates > 0, completed = 0) exits normally after recording attempts and writing summary. Invalid arguments, data fetch failures, database failures, and thrown errors remain failures.
- Scheduled eval and sweep workflows pass `--allow-empty`; manual dispatches do not.

## Observability and safeguards

No retry loops or extra provider spend. Workflow summaries preserve candidate/completed/aborted counts; Supabase retains aborted attempts. Sync database status and Slack degradation alerts remain intact. Only GitHub Actions conclusion changes for expected partial/empty external-provider conditions.
