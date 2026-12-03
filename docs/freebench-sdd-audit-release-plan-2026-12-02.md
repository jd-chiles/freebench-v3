# Plan: FreeBench benchmark, router, and release audit

This plan will complete an evidence-backed review of FreeBench’s Auto Router, benchmark logic, scoring, data workflows, and production release path. It will preserve the agreed boundary: inspect production read-only, run active tests in staging, prioritize router quality and reliability, and apply the required database migration through GitHub Actions before releasing dependent code.

## Goal

Find and fix reproducible logical, data-quality, reliability, and workflow defects across the router and benchmarking system. Record the production infrastructure map and leave traceable SDD requirements, regression tests, GitHub Actions evidence, migration status, and release evidence for the handoff.

## In scope

- Reconcile the local tree with the latest GitHub state and the fixes Anti Gravity has already pushed, especially the reported qualified-leader correction. Preserve unrelated local work.
- Audit Auto Router routing decisions, provider/model eligibility, health signals, retry and fallback behavior, latency, failure handling, configuration, CLI/API parity, and route reporting. Optimize for quality and reliability first.
- Audit benchmark input ingestion, source/version attribution, score normalization, cohort and coverage rules, composite calculations, FB-Eval grading/execution/aggregation, incomplete runs, persistence, publication, and displayed rankings.
- Audit scheduled and manual GitHub Actions workflows, their inputs, secrets by name only, concurrency and retry behavior, failure visibility, stale data handling, and production write boundaries.
- Add regression and workflow coverage for confirmed issues. Make the smallest complete code and documentation changes.
- Document the verified infrastructure map: production Vercel and Supabase identifiers, GitHub repository and Actions schedules, npm package, and required environment-variable names. Never include secret values.
- Apply database changes only to the confirmed production project through the authorized GitHub Actions migration path, after staging and verification gates pass. Push/release only after migration success and CI success, consistent with the earlier authorization.

## Agreed constraints and evidence

- Production must remain read-only during the audit. Functional tests and experiments that write data run in staging.
- The user confirmed the live models endpoint and Supabase project `wekfapdtdzkaudkymrpb` returned the same `updated_at` value, `2026-12-02T23:55:28.189698+00:00`. Recheck read-only before migration and record timestamp and response evidence.
- The user reports the `v_leaderboard_models` qualified-leader discrepancy was fixed and pushed: the view had `gemini-4-hydrogen` at row 0 while the qualified API leader was `gemini-3-flash`. Treat this as a claimed upstream fix until the current branch, diff, deployment, and regression coverage confirm it.
- The local Supabase CLI link and Vercel project metadata identify `freebench-v3`; production data timestamp comparison is the evidence tying the live API to that Supabase project.
- Checked-in Actions currently include CI, hourly provider/probe sync, 12-hour benchmark/pulse sync, 6-hour FB-Eval, weekly FB-Eval sweep, 6-hour social digest, and manual npm publishing. The repository does not currently show a SQL migration job. Existing Supabase URL/service-role secrets serve application scripts; they do not themselves provide a DDL migration path.
- The planned migration `supabase/migrations/0006_eval_incomplete_scores.sql` makes incomplete aggregate scores nullable and adds transactional FB-Eval persistence/publication. Its target must be confirmed before it is applied.
- Prior local checks were reported passing (typecheck, lint, build, and 169 tests across 24 files). Re-run checks on the reconciled final source and record the exact results; those older results do not verify current GitHub state or production migration.
- The current worktree contains many audit edits and unrelated generated/local changes. Inspect ownership and diffs before staging anything; do not reset, overwrite, or commit unrelated work.

## SDD workflow

The repository does not currently contain a project-local `.sdd/` runner. On December 3 the owner confirmed the Free tier. SDD was initialized locally with an isolated staging plan and zero added hosted demand. Complete the hosted capacity check before any hosted workload change. The runner creates local artifacts. The capacity check covers the staging tests, migration, and ongoing production workloads in this plan. Use the installed project-local runner for the feature. Use the lifecycle in order: `draft → specified → planned → implementing → verifying → complete`. Keep the request, requirements, design, plan, verification strategy, change log, release record, and retrospective in `docs/sdd/features/freebench-audit/`; let the runner own feature state and append-only evidence.

### Supabase Free tier capacity check

1. Read the production project's plan, organization usage, and project capacity from Supabase with read-only access. Verify available project slots if hosted staging is needed. Check the current [Supabase pricing](https://supabase.com/pricing) and [billing rules](https://supabase.com/docs/guides/platform/billing-on-supabase) for the scope of each limit. Published Free limits include 500 MB of database size per project, 5 GB of uncached egress, 5 GB of cached egress, 1 GB of file storage, and two active projects.
2. Record current usage, the applicable limit, projected peak usage, and remaining headroom for each resource the feature uses. Include table and index growth from scheduled runs and stored prompt results, peak space during migration, API egress and retries, and database connections, CPU, and memory during overlapping workflows. Use actual row sizes and workflow counts where available. Account for shared quotas where applicable.
3. Use isolated local Supabase with bounded fixtures for staging when it can verify the required behavior. If hosted staging is needed, confirm its target and capacity separately. Cap suite size and concurrent jobs where necessary. Recheck headroom before hosted staging writes and the production migration, then record observed usage after release.
4. If the projected workload needs more resources, consult the user before executing SDD initialization. Provide the measured baseline, the resource and estimated shortfall, and any viable Free tier option. If available usage data cannot establish that a hosted change fits, defer that change while continuing isolated local work. Any paid upgrade, add-on, or increase beyond Free tier capacity requires the user's approval.

Use stable requirement IDs (`REQ-###`) and task IDs (`TASK-###`). Map every verification command and observation to requirements with the runner’s `record` command. Log failures as well as passing reruns. Before dispatching any sub-agent, record a started activity and run ID; record its completed or failed result afterward. Never mark a task or feature complete based on inspection alone.

## Sprint schedule and status

| Sprint | Scope | Exit evidence |
| --- | --- | --- |
| 0. Baseline and capacity | Reconcile source, measure production capacity, and run local regression checks | Recorded commit, local results, and Free tier assessment |
| 1. Specify and audit | Initialize SDD, map infrastructure, and audit the router, scoring, and Actions in parallel | Approved requirements, design, and a prioritized findings register with file references |
| 2. Fix and validate | Resolve confirmed findings, test with bounded fixtures, and rehearse the migration in isolated staging | Regression checks, comparisons with the baseline, successful migration rehearsal, and reviewed diffs |
| 3. Release and handoff | Verify the target and migration credentials, apply through GitHub Actions, release the dependent changes, and document the deployed state | Migration and CI run links, deployed SHA, read-only production checks, and SDD release evidence |

### Sprint 0 evidence for December 3, 2026

- `git ls-remote origin refs/heads/main` returned `5f635722e997e59ab4bdb04485c472c29763138b`, matching the local base. The working tree contains audit edits and local artifacts. The reported leader fix still needs confirmation.
- `supabase projects list -o json` confirmed the linked project is active. Read-only `supabase db query --linked` returned 13,727,411 database bytes, 106,496 bytes for `eval_runs`, and 16 of 60 database connections at the time sampled. The 27 existing eval rows averaged 1,179 bytes for `prompt_results`, with a maximum of 1,566 bytes. The migration RPC and `source_revision` column were absent in the live schema.
- The checked-in schedules request up to 24 eval targets per day plus 150 per weekly sweep before manual runs, retries, and time budgets. A 30-day window with five sweeps would request up to 1,470 targets. At the observed maximum, one persisted row per target would add about 2.3 MB of prompt payloads before row and index overhead. This is a sizing scenario, and the measured maximum is not an enforced payload limit.
- `npm test` passed all 169 tests across 24 files. `npm run typecheck -- --incremental false` passed. `npm run lint` passed.
- **Capacity check pending.** The owner confirmed the Free tier. The usage dashboard requires sign-in. Billing-cycle egress and peak compute data are still needed. Use isolated local staging for the sprint plan, so it requests no additional hosted project slot. Docker Engine 29.8.2 responded to `docker info` with elevated permissions. The local Supabase stack still needs validation.

## Requirements and acceptance criteria

- **REQ-001 — Safe baseline:** The audit starts from a recorded GitHub SHA and local status. Existing Anti Gravity changes and user edits are preserved, and any overlap is resolved before editing.
- **REQ-002 — Router correctness:** For representative route requests, the selected model/provider is eligible and available, honors caller constraints, and is explainable. Failures, timeouts, rate limits, retries, and fallback terminate predictably without returning a misleading success.
- **REQ-003 — Router quality and efficiency:** Staging measurements compare route quality, success rate, fallback rate, latency, and cost/consumption signals where available. Changes improve or preserve reliability and do not trade away quality without an explicit reason.
- **REQ-004 — Benchmark validity:** Source data, suite version, model identity, denominators, normalization, coverage, and composite score are handled consistently. Missing evidence is distinguishable from a true zero.
- **REQ-005 — FB-Eval integrity:** Incomplete, failed, stale, duplicate, or concurrent runs cannot publish misleading or older scores. Completed run history and published score rows stay consistent.
- **REQ-006 — Workflow safety:** GitHub Actions inputs are validated, secret values never enter logs, scheduled/manual jobs have understandable failure outcomes, and production writes are limited to intended jobs.
- **REQ-007 — Production change safety:** Production inspection is read-only until a reviewed migration is run. The migration Action proves the target project ref before applying SQL, reports the migration result, and dependent application code is released only after migration success.
- **REQ-008 — Handoff documentation:** The infrastructure map lists verified systems, identifiers, workflow schedules, package/release path, environment-variable names, verification sources, and known gaps without secret values.
- **REQ-009 — Evidence-backed completion:** All relevant CI checks pass on the release commit; regression tests cover confirmed bugs; staging scenarios pass; production migration status and post-migration health are verified; final diff contains only reviewed work.
- **REQ-010 — Supabase Free tier:** Measured usage and projected staging, migration, and production demand fit within the applicable Free limits before changing hosted workloads. Consult the user before initializing if more resources are required.

## Ordered implementation plan

- [ ] **TASK-001: Reconcile source and ownership [REQ-001].** Inspect branch, local status, current origin/main SHA, recent commits, deployed SHA, active audit diff, and Anti Gravity’s pushed changes. Identify the already-fixed leader issue and any overlapping edits. Do not stage generated or unrelated files. Record baseline evidence.
- [ ] **TASK-002: Check Supabase capacity and start the SDD feature [REQ-001, REQ-009, REQ-010].** Record the read-only baseline and initialize locally with zero added hosted demand. Verify full production headroom before release. Create feature artifacts, carry forward the baseline evidence, and advance through draft, specified, and planned after their gates pass.
- [ ] **TASK-003: Map architecture and production boundaries [REQ-006, REQ-007, REQ-008].** Trace user/API requests through router, data, scoring, and persistence paths. Inventory production and staging resources; verify production identity via read-only timestamp comparison. Confirm staging target and available migration credentials without exposing values. Record any unknowns.
- [ ] **TASK-004: Audit Auto Router [REQ-002, REQ-003].** Trace routing from request parsing through candidate filtering, ranking, provider call, timeout/retry, fallback, and response. Build deterministic staging scenarios for eligible/ineligible providers, outages, rate limits, malformed responses, constraints, and latency. Identify and rank defects with reproducer and code/data evidence.
- [ ] **TASK-005: Audit benchmark and FB-Eval pipeline [REQ-004, REQ-005].** Trace each benchmark source into validation, alias mapping, normalization, aggregation, composite ranking, API/UI display, and research cohort. Trace FB-Eval prompts through model invocation, sandbox/grader, run status, persistence, and publication. Check null/zero semantics, partial coverage, stale results, concurrency, deduplication, versioning, denominators, and timestamp ordering.
- [ ] **TASK-006: Audit GitHub Actions operations [REQ-006, REQ-007].** Review workflow triggers, permissions, inputs, shell boundaries, concurrency, timeouts, retry behavior, secrets-by-name, and writes. Design a dedicated manual migration workflow if no established one is found. Pin the CLI/tool version, assert the production project ref, list migrations before and after, and fail closed on a mismatched target or failed migration. Confirm required GitHub secret names are available; never print values.
- [ ] **TASK-007: Consolidate and prioritize findings [REQ-002–REQ-007].** Merge overlapping audit results, distinguish confirmed defects from risks and recommendations, assign severity based on user/data/ranking impact, and link each finding to a reproducer, source path, and requirement. Do not implement speculative changes without a demonstrated problem.
- [ ] **TASK-008: Fix confirmed defects in bounded batches [REQ-002–REQ-006].** Implement the smallest fixes in router, benchmark/eval logic, and workflow code. Add a regression test for each confirmed bug and document any public scoring or routing behavior change. Keep staging active for write tests; keep production read-only.
- [ ] **TASK-009: Validate on staging [REQ-002–REQ-006].** Run unit and integration checks plus representative router/eval workflows against staging. Compare score outputs and router reliability/latency against the recorded baseline. Verify partial/failed evals stay incomplete, completed scores publish atomically, and leader selection matches qualification rules.
- [ ] **TASK-010: Verify and review the full release diff [REQ-001–REQ-009].** Run typecheck, lint, the full test suite, build, and relevant workflow validation. Reconcile results against CI for the exact SHA. Inspect `git diff` and `git status`; exclude unrelated files and confirm every requirement has passing evidence.
- [ ] **TASK-011: Write infrastructure and audit handoff [REQ-008].** Create or update the infrastructure map with Vercel project identity, Supabase project ref/URL/region, verified live data linkage, GitHub repo/workflow schedules, npm package and publish workflow, environment-variable names, migration path, and what remains unverified. Include the audit findings, decisions, commands, and deployment/migration evidence in the SDD release artifacts.
- [ ] **TASK-012: Apply the migration through GitHub Actions [REQ-007, REQ-009].** After staging and code checks pass, run the reviewed migration workflow against the exact confirmed production ref. Capture the run URL/SHA, migration list before/after, and outcome. Stop release if target, credentials, or migration result cannot be verified.
- [ ] **TASK-013: Push and verify release [REQ-001, REQ-006–REQ-009].** Push only the reviewed and authorized changes once the migration succeeds. Wait for GitHub CI and the production deployment workflow/provider to finish. Verify deployed SHA, live API data, score publication, and router health with read-only production checks. Record release evidence and close the SDD feature only when all gates pass.

## Verification strategy

- **Supabase capacity:** Keep a dated record of actual usage, applicable limits, projected peak demand, and headroom. Recheck before hosted staging writes and the migration, and compare actual usage after release.

- **Source and ownership:** Compare local HEAD/status with origin and GitHub commit/Actions state; preserve any unrelated dirty files and identify the exact release SHA.
- **Router:** Deterministic tests for eligibility, ranking, provider failure, timeout, rate limit, retry budget, fallback, and request constraints; staging probes for success rate, fallback rate, latency, and response validity.
- **Benchmark ingestion/scoring:** Fixtures for invalid values, aliases, release tags, pagination boundaries, category mapping, missing/partial coverage, true zero scores, and composite calculations; compare expected rankings and explainable component values.
- **FB-Eval:** Regression cases for incomplete and aborted runs, unattempted pillars, grader/sandbox failures, duplicate/concurrent runs, stale writes, and atomic publication. Confirm DB behavior on staging before production.
- **Actions:** Static/workflow validation plus manual staging dispatch where supported. Check invalid input rejection, project-ref guard, no secret output, failure propagation, and migration before/after state.
- **Release:** Exact GitHub Actions checks on release SHA; migration workflow success; post-deploy read-only API and data freshness checks. Record command/run identifiers and observed counts/statuses.

## Risks and dependencies

- **Staging target is not yet identified.** Do not assume another Supabase project is staging based on its name; establish its ref and ownership before running any writes.
- **Migration workflow credentials are not yet confirmed.** Existing app service-role credentials do not establish a DDL route. A dedicated Actions path may require Supabase CLI access-token and database-password secrets; verify availability without revealing values.
- **Concurrent work is in progress.** Anti Gravity may have pushed changes since the last local inspection. Reconcile before editing or pushing to avoid duplicate or conflicting work.
- **The release path may deploy automatically on push.** Confirm the Vercel Git integration behavior and sequence migration before releasing code that calls the new RPC.
- **The benchmark audit is broad.** Keep findings and fixes evidence-based; split changes into SDD revisions if a discovery changes design or production behavior materially.

## Decisions settled

- Production access during the audit is read-only; active tests run in staging.
- Auto Router default objective is quality and reliability first.
- The user previously authorized migration and push after tests pass; the plan preserves that order and adds target verification and migration success as release gates.
- The exact live API/Supabase timestamp and the user-reported pushed leader fix are inputs to verify and document.

## Open item

- Identify the staging environment and confirm its Supabase project ref before write tests. If no staging project exists, stop before provisioning or using an unconfirmed project and resolve the target with the user.

## Definition of done

The SDD feature is complete when every confirmed finding has a disposition (fixed with regression coverage, accepted risk, or deferred with reason), all requirements map to actual passing evidence, staging scenarios pass, the migration is verified in the intended production project through GitHub Actions, the authorized release is pushed and deployed, the live service is checked read-only, and the final documentation matches the deployed state.
