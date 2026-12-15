# Plan: Workflow reliability

## Sprint 1 — Evaluation reliability (P0, engineering, two days)
- [x] TASK-001: Rank scheduled batches and alternate offerings, separate model denial from account cooldown, report sanitized failure categories and test regression cases [REQ-001].
## Sprint 2 — Delivery (P0, release engineering, one day)
- [x] TASK-002: Add offline CI smoke checks, supersede stale PR checks, scope permissions and replace OTP-dependent publish path [REQ-002].
## Sprint 3 — Release readiness (P1, maintainer, one day)
- [x] TASK-003: Run local gates and document remaining hosted checks, rollback and owner actions [REQ-003].

Sprint 3 depends on both earlier sprints. Hosted rollout is a separate approval gate. See the [release record](06-release.md) for exit criteria.
## Sprint 4 — Dependency repair (P0, engineering, one day before release)
- [x] TASK-004: Update the lockfile and verify audit, tests, typecheck and builds [REQ-004].

## Hosted acceptance backlog

| Priority | Owner and dependency | Action and acceptance |
| --- | --- | --- |
| P0 | Package owner before next tag | Configure the trusted publisher in docs/INFRASTRUCTURE.md. Dry run from main. At next approved release verify the registry version and provenance. |
| P0 | Maintainer after authorized push | Require a clean Ubuntu install and green verify job. Compare the next 20 standard evaluations to 3 successes in 20. Target at least 18 successes with no increase in empty batches. Count partial, empty and completed batches separately. |
| P1 | Provider maintainer after first sweep | For each failed provider verify free access and schema with an approved staging fixture. Check Cloudflare 400 payload compatibility, Cloudflare 403 entitlement, Kilo model access, SambaNova balance and Pollinations limits. Compare Mistral pacing against actual quota. Do not enable billing or drop providers to clear alerts. |
| P1 | Operations before production approval | Verify hosted peak capacity and billing-cycle egress under freebench-audit TASK-004. Confirm that partial sync failures surface under the existing local --fail-on-partial change. |
| P2 | CLI maintainer after release validation | Compare bundle content and investigate the 193 KB compressed growth. Recheck CLI and MCP on minimum supported Node before changing package engines. |
