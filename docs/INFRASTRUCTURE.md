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

The web app reads `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Jobs that write application data use `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Sync and eval use `SITE_URL` and `REVALIDATE_SECRET` for revalidation. Provider credentials and optional observability and social settings are listed by name in the respective workflows.

## Staging and migration

Use isolated local Postgres with fixtures for staging. Check hosted headroom in the [Supabase Usage dashboard](https://supabase.com/dashboard/org/vercel_icfg_XLBsuCsVvy1D8Dsj9AECZ9Mg/usage) before increasing workloads.

Production migrations `0005`–`0007` were applied through the linked CLI on December 3, 2026. The production ledger and both writer functions were verified before pushing the app. The GitHub workflow pins its CLI and setup action. It accepts an up-to-date ledger, computes the pending sequence from the checked-out SQL, and rejects a divergent remote history or dry-run plan.

### Configure and run GitHub Actions

1. Create a [scoped Supabase access token](https://supabase.com/docs/guides/platform/personal-access-tokens) for `freebench-v3` only, with the permissions needed to link the project and run database migrations. Save it as `SUPABASE_ACCESS_TOKEN` in [GitHub Actions secrets](https://github.com/jd-chiles/freebench-v3/settings/secrets/actions). The CLI used its authenticated login role successfully without an explicit database password.
2. Dispatch `migrate-production.yml` from `main` with project ref `wekfapdtdzkaudkymrpb` and `apply` false. Review the commit SHA and pending files in the run summary. An up-to-date database produces a successful no-op plan.
3. For a planned schema change, dispatch again with `apply` true and the reviewed SHA in `confirm_sha`. The workflow rechecks the target, ledger, and dry-run before applying and verifies the remote ledger afterward. Land migrations before the application changes that depend on them.

## Release authentication

Configure an [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for package `freebench`, GitHub owner `jd-chiles`, repository `freebench-v3`, workflow `publish-cli.yml`, no environment. The publish workflow uses Node 22 and npm 11 with GitHub OIDC. No OTP or NPM_TOKEN is passed. Keep 2FA enabled. Dispatch a dry run before tagging. A dry run verifies packaging only. Manual runs require main. Never replay a tag without checking the published version first.

Scheduled FB-Eval writes consult up to 500 runs from the past day. Recently incomplete offerings rank behind other eligible options and remain retryable. Summaries show abort categories. A batch with eligible candidates and no completions still fails.

## Production candidate checks

Use Node 22 and npm ci. The app loads Inter and JetBrains Mono from locked Fontsource packages. Build with the Supabase environment unset for a deterministic seed fixture. Run npx playwright install --with-deps chromium webkit followed by node scripts/smoke-audit.mjs --browser after npm run build. The script uses a loopback server. Run npm run build:cli and node scripts/smoke-mcp.mjs for the bundled offline MCP contract.

The newsletter endpoint returns 503 when storage is unavailable. Existing addresses receive the same confirmation as new ones. No delivery schedule is implied. Report endpoints return 409 during a concurrent write and 503 on storage errors. Clients may retry a failed report. Successful reports retain the existing cooldown. Cross-instance deduplication is best effort.

Scheduled syncs use --fail-on-partial. Failed syncs exit nonzero regardless of that flag. Revalidation requires SITE_URL and REVALIDATE_SECRET on Actions. The six-hour evaluation step exports frontier_ and unscored_ counts independently. Check completed scores, no-eligible batches and provider errors in the summaries before judging recovery.
