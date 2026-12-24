# Release record: FreeBench audit

Status: Draft

## Observable change

The release bounds router attempts, preserves missing FB-Eval grades, and publishes completed scores in one database transaction. The benchmark and eval workflows report incomplete work and share a bounded workload plan. The infrastructure runbook records how to stage, migrate, and verify the deployment.

## Requirement and evidence summary

See the [Sprint 1 findings](../../../freebench-sprint-1-audit.md) and [Sprint 2 evidence](sprint-2-evidence.md) for checked contracts and remaining staging work. The SDD evidence log holds exact local commands. Record the release commit, GitHub Actions migration run, CI run, and live deployment before marking this record ready.

## Compatibility, configuration, security, and migration notes

The recorded CLI migration advanced production through 0007. Confirm the current ledger before planning any further changes. The dedicated Actions path still needs authenticated verification. The local staging environment uses a temporary network-isolated Postgres container. Hosted Supabase stays on its Free allocation.

## Limitations

The [bootstrap CI run](https://github.com/jd-chiles/freebench-v3/actions/runs/47100128976) passed on `344af58`. The owner authorized the linked CLI for the one-time production migration. It applied `0005`–`0007` to `wekfapdtdzkaudkymrpb`, and the ledger and both writer functions were verified. The application was pushed through commit `582164b`, and [CI passed](https://github.com/jd-chiles/freebench-v3/actions/runs/47144752314).

Hosted billing-cycle egress and peak compute headroom remain unverified.

## Current production verification — 2026-12-24

The current `main` revision is `1505b6110261e30652207c2378e3c7c986da76b1`. GitHub Actions CI run [50730766522](https://github.com/jd-chiles/freebench-v3/actions/runs/50730766522) succeeded for that exact SHA, and GitHub's Vercel status for the same commit is successful. The production site is already serving the current FreeBench application; no new application change was required for this launch request.

A manual, non-applying migration plan run [51473807387](https://github.com/jd-chiles/freebench-v3/actions/runs/51473807387) validated the fixed project ref and checked-out SHA, then stopped at the credential-presence check. Follow-ups [51475105238](https://github.com/jd-chiles/freebench-v3/actions/runs/51475105238) and [51612076742](https://github.com/jd-chiles/freebench-v3/actions/runs/51612076742) confirmed a non-empty secret was passed to the job, but Supabase denied the `supabase link` project-access request. The latter run was after the project was unpaused and had the same denial. Migration planning and apply steps were skipped; no SQL ran. The current production migration ledger therefore could not be rechecked through Actions. The local production build, 231 tests, typecheck, and lint all passed on the current checkout.

The operator reports that Supabase still showed the project as inactive while restart was in progress. The latest read-only workflow retry [51613714103](https://github.com/jd-chiles/freebench-v3/actions/runs/51613714103) still received an access-control denial at `supabase link`; it did not reach migration history and applied no SQL. Wait until Supabase reports the project active, then retry. If the same denial persists while active, investigate the token's project scope and account role. Obtain current Supabase usage data for database, egress, storage, and compute before recording Free-tier headroom. The Cloud workspace's outbound policy also returned HTTP 403 for direct requests to the production site, so the API response itself was not independently checked from this shell.
