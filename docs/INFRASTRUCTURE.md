# FreeBench infrastructure

| System | Production location |
| --- | --- |
| Public site and API | [freebench.org](https://www.freebench.org) and [models API](https://www.freebench.org/api/v1/models) |
| Vercel | [jdhermesagent-5042s-projects/freebench-v3](https://vercel.com/jdhermesagent-5042s-projects/freebench-v3) |
| Supabase | `freebench-v3`, ref `wekfapdtdzkaudkymrpb`, East US (North Virginia), Free plan confirmed by the owner |
| GitHub | [jd-chiles/freebench-v3](https://github.com/jd-chiles/freebench-v3) |
| npm | `freebench` built from `packages/cli` |

The Supabase API origin is `https://wekfapdtdzkaudkymrpb.supabase.co`. The owner matched a model update timestamp between this project and the live API. The linked CLI project and production schema were checked read-only on December 3, 2026.

## GitHub Actions

Schedules are UTC. Workflow definitions are under [`.github/workflows`](../.github/workflows).

| Workflow | Trigger |
| --- | --- |
| `sync.yml` | Hourly at :00 or manual |
| `benchmarks.yml` | 00:15 and 12:15 or manual |
| `eval.yml` | Every six hours at :30 or manual |
| `eval-sweep.yml` | Sunday at 08:00 or manual |
| `social.yml` | Every six hours at :15 or manual |
| `ci.yml` | Push to `main` and pull requests |
| `publish-cli.yml` | Version tags or manual dispatch |
| `migrate-production.yml` | Manual dispatch from `main`; dry-run by default, apply requires explicit input and matching SHA confirmation |

The web app reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Jobs that write application data use `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Sync and eval use `SITE_URL` and `REVALIDATE_SECRET` for revalidation. Provider credentials, optional observability and social settings, and `NPM_TOKEN` are listed by name in the respective workflows.

## Staging and migration

Run active tests against an isolated local database with fixtures. Monitor hosted usage in the [Supabase Usage dashboard](https://supabase.com/dashboard/org/vercel_icfg_XLBsuCsVvy1D8Dsj9AECZ9Mg/usage) before migration or workload changes. A read-only production ledger check confirmed migrations `0001`–`0004` are applied; the matching local Supabase CLI dry-run reported exactly `0005`, `0006`, and `0007` pending. The manual workflow verifies this baseline and stops if the local files, remote ledger, or dry-run differ. It pins the Supabase setup action to the verified `v3.2.0` commit and Supabase CLI `2.101.0`.

The workflow requires one Actions repository secret named `SUPABASE_ACCESS_TOKEN`; no database password was passed to the verified local dry-run, and the workflow does not accept credentials as dispatch inputs. The repository secret listing showed no migration credential, so this secret must be configured before dispatch. The workflow is manual only and limits use to `main`. Supabase CLI `2.101.0` was verified to link the fixed project from a fresh empty work directory without a config file or explicit database password.

To introduce the current migrations without deploying their dependent application code, first land a migration-only change on `main` containing the reviewed workflow, migration files `0005`–`0007`, and this runbook update. Do not include the writer or sync code that depends on those migrations in that change. Configure `SUPABASE_ACCESS_TOKEN` as a repository Actions secret. Dispatch `migrate-production.yml` from `main` with project confirmation `wekfapdtdzkaudkymrpb` and `apply` left false. Review the run summary and verify its checked-out SHA and pending sequence. Dispatch again with `apply` true and `confirm_sha` set to the SHA from the reviewed dry-run. The apply run repeats all preflight checks, applies migrations, then verifies that `0001`–`0007` are recorded remotely. Only after that verification should the dependent writer/sync code be merged to `main` and allowed to deploy. Do not dispatch the workflow from another branch.
