# Scheduled workflow notification reliability

Status: Draft

## Authorized outcome

Stop GitHub Actions from reporting routine scheduled provider throttles, billing restrictions, probe degradation and no-result eval batches as CI/CD failures, while retaining failure status for real orchestration, persistence, configuration and script errors.

## In scope

- Make scheduled sync/benchmark workflows non-fatal for partial external-provider outcomes while preserving strict behavior for manual dispatch.
- Allow scheduled FB-Eval jobs to record and summarize an all-aborted batch without failing the workflow; preserve strict manual dispatch behavior.
- Keep genuine setup, Supabase, script, and workflow errors failing.
- Add outcome tests and record the actual recurrent GitHub failure signatures.

## Out of scope

- Changing provider health checks, disabling alerts, editing secrets, changing production data, or muting GitHub notifications globally.
- Changing evaluation criteria or hiding aborted attempts from Supabase or GitHub summaries.
- Modifying workflow schedule cadence or retrying paid provider requests.

## Evidence and constraints

- On 2026-12-20, hourly sync runs repeatedly exited 1 after successful provider catalog sync due to partial/degradation outcomes.
- 12-hour benchmark sync exited 1 after updating 298 benchmark rows and 45 pulse items.
- scheduled FB-Eval runs repeatedly had 0 completed results due upstream HTTP 429/403/402 and timeouts, then threw “selected eligible candidates but produced no completed results.”
- Scheduled jobs must remain observable in workflow summaries and persisted records. Unrelated dirty files must remain untouched.
