# Release record: FreeBench audit

Status: Draft

## Observable change

The release bounds router attempts, preserves missing FB-Eval grades, and publishes completed scores in one database transaction. The benchmark and eval workflows report incomplete work and share a bounded workload plan. The infrastructure runbook records how to stage, migrate, and verify the deployment.

## Requirement and evidence summary

See the [Sprint 1 findings](../../../freebench-sprint-1-audit.md) and [Sprint 2 evidence](sprint-2-evidence.md) for checked contracts and remaining staging work. The SDD evidence log holds exact local commands. Record the release commit, GitHub Actions migration run, CI run, and live deployment before marking this record ready.

## Compatibility, configuration, security, and migration notes

The historical Sprint 2 snapshot below recorded production through 0004 at that time. A later owner-authorized CLI migration applied 0005–0007, as documented below. A fresh local rehearsal applied migrations 0001–0011, passed newsletter insert-only privilege/RLS checks and passed publication race fixtures against disposable network-isolated Postgres. CI now repeats this rehearsal with a digest-pinned Postgres image. The current production ledger has not been re-read, so migrations 0008–0011 are not confirmed in production. Confirm the live ledger before planning any further changes. The dedicated Actions path still needs authenticated verification. Hosted Supabase stays on its Free allocation.

## Limitations

The [bootstrap CI run](https://github.com/jd-chiles/freebench-v3/actions/runs/47100128976) passed on `344af58`. The owner authorized the linked CLI for the one-time production migration. It applied `0005`–`0007` to `wekfapdtdzkaudkymrpb`, and the ledger and both writer functions were verified in that historical run. The application was pushed through commit `582164b`, and [CI passed](https://github.com/jd-chiles/freebench-v3/actions/runs/47144752314). These records are not a current migration-ledger check.

The workflow still needs a project-scoped GitHub Actions credential before its first authenticated run. Hosted billing-cycle egress and peak compute headroom remain unverified.

