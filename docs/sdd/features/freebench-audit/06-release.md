# Release record: FreeBench audit

Status: Draft

## Observable change

The release bounds router attempts, preserves missing FB-Eval grades, and publishes completed scores in one database transaction. The benchmark and eval workflows report incomplete work and share a bounded workload plan. The infrastructure runbook records how to stage, migrate, and verify the deployment.

## Requirement and evidence summary

See the [Sprint 1 findings](../../../freebench-sprint-1-audit.md) and [Sprint 2 evidence](sprint-2-evidence.md) for checked contracts and remaining staging work. The SDD evidence log holds exact local commands. Record the release commit, GitHub Actions migration run, CI run, and live deployment before marking this record ready.

## Compatibility, configuration, security, and migration notes

The production migration ledger currently ends at 0004. Migrations 0005 through 0007 need validation through the dedicated GitHub Actions path before the dependent app and jobs are deployed. The local staging environment uses a temporary network-isolated Postgres container. Hosted Supabase stays on its Free allocation.

## Limitations

The migration-only commit `344af58` is on GitHub `main` and the manual workflow is registered. The [bootstrap CI run](https://github.com/jd-chiles/freebench-v3/actions/runs/47100128976) passed on that exact commit. The production migration and app release are pending. The child application commits `0b63663` and `08c933b` remain local until the schema is ready. The last authenticated repository secret listing showed no project-scoped migration secret, and hosted billing-cycle egress and peak compute headroom remain unverified.
