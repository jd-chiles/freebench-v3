# Workflow reliability — local release candidate

## Incident evidence as of December 14, 2026

GitHub returned no open issues or PRs. The 100 most recent runs contained 14 green CI runs, 26 green provider syncs, 17 green benchmark syncs and 20 green social runs. Standard evaluation failed 17/20 times. Both weekly sweeps failed. One publication failed. The 19 evaluation failures included 26 failed jobs because sweeps use a provider matrix. Each failed job logged at least one batch with eligible candidates and zero completed scores. The standard workflow fails if either batch fails, even when its sibling completes.

- [Standard evaluation](https://github.com/jd-chiles/freebench-v3/actions/runs/49311432863) selected two unavailable Cloudflare frontier targets. The old scheduler trimmed before considering recent failures. Incomplete scores remained eligible, so the same targets could occupy subsequent batches. All 17 failed standard jobs included HTTP 403.
- [Weekly sweep](https://github.com/jd-chiles/freebench-v3/actions/runs/49178621975) showed Kilo 401 paid-model access, Pollinations 402 free limit, Mistral 429 and Cloudflare 400/403 and time budget exhaustion. The [prior sweep](https://github.com/jd-chiles/freebench-v3/actions/runs/47675016786) also had five failed jobs. HTTP codes alone cannot establish all account settings.
- [Publication](https://github.com/jd-chiles/freebench-v3/actions/runs/46958137761) reached npm publish and failed EOTP. The former missing-token branch could also exit successfully without publishing.

## Local changes and limits

REQ-001 uses recent incomplete scores and provider diversity within the same caps. No scoring changes. The history read requires eval_runs and fails explicitly on database errors. If all options are blocked a job can still fail. REQ-002 adds offline gates and trusted publishing. REQ-003 separates local checks from the hosted backlog in the [plan](03-plan.md). REQ-004 updates CSV parsing, validation, test tooling and PostCSS. Nine npm audit entries fell to zero. Development uses Node 22.20.0. Compressed package size rose from 622.4 to 815.5 kB.

No deployment, release, account change, paid evaluation or database migration. Evidence is in .sdd/evidence/workflow-reliability.jsonl. If regressions occur, withhold release and isolate scheduling changes from dependency changes. Restore the previous scheduler via reviewed change if completed coverage falls. Keep releases paused on identity errors and do not restore token fallback. Validate the hosted backlog before declaring production recovery.
Status: Ready

Scope is local review only. Hosted gates remain open. The production build generated 67 pages and homepage first-load JS rose from 157 to 170 kB.
