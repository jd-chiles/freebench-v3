# Verification

- REQ-001: Compare `git ls-remote origin refs/heads/main` with HEAD and review status.
- REQ-002: Exercise router eligibility, retry and fallback fixtures.
- REQ-003: Compare success, quality and p95 latency on paired staging fixtures.
- REQ-004: Run benchmarks, rollup, scoring and cohort checks.
- REQ-005: Run reference eval and isolated SQL publication cases.
- REQ-006: Verify workflow definitions and staging failure scenarios.
- REQ-007: Record staging rehearsal, target ref and migration run URL.
- REQ-008: Verify docs against workflow and project metadata.
- REQ-009: Run tests, lint, typecheck, build and confirm CI SHA.
- REQ-010: Record size, egress and compute headroom before hosted changes.

The offline router benchmark reports planning latency and catalog-score behavior against a snapshot SHA. It validates route selection and filters without provider calls. It does not satisfy live inference quality, success-rate, or p95 latency measurements; collect those in an approved staging replay with pinned prompts and endpoints.

## Current release check — 2026-12-24

- `npm test`: passed, 231 tests across 34 files.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- CI run [50730766522](https://github.com/jd-chiles/freebench-v3/actions/runs/50730766522): passed for `1505b6110261e30652207c2378e3c7c986da76b1`.
- GitHub Vercel status for that SHA: success.
- Migration dry-run [51473807387](https://github.com/jd-chiles/freebench-v3/actions/runs/51473807387): blocked at credential-presence validation because `SUPABASE_ACCESS_TOKEN` is not configured; no database connection or write occurred.
- Follow-up dry-run [51475105238](https://github.com/jd-chiles/freebench-v3/actions/runs/51475105238): credential-presence check passed and GitHub masked `SUPABASE_ACCESS_TOKEN` into the job. `supabase link --project-ref wekfapdtdzkaudkymrpb --yes` was denied by Supabase project access control. Migration planning and apply steps were skipped; no SQL ran. The token's project scope and the authenticated Supabase member role still need confirmation.
- Follow-up after the project was unpaused [51612076742](https://github.com/jd-chiles/freebench-v3/actions/runs/51612076742): same result. Credential check passed, but `supabase link` returned the same access-control denial. Dry-run, apply, and ledger verification were skipped; no SQL ran. Unpausing did not change the Management API authorization failure.
- Later retry [51613714103](https://github.com/jd-chiles/freebench-v3/actions/runs/51613714103): same denial at `supabase link`. The operator reported that Supabase still showed the project as inactive while it was restarting. This run did not reach migration history; no SQL ran. Wait for the dashboard to show the project active before retrying.
- Supabase Free-tier headroom: not verified because billing-cycle egress and peak compute data were unavailable.
- Direct production endpoint request from this Cloud shell: HTTP 403 from the environment's restricted outbound network; this is not evidence of an application response failure.
