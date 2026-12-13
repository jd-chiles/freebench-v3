# FreeBench sprint 2 — From model search to a working route

Proposed for December 14–18, 2026 · One engineer · Five working days · Candidate v0.5.0

**Goal** — A developer arriving on a coding or credit guide can choose an eligible model, preview a route without credentials and understand what to do if the first provider fails. Prove the path locally without spending inference credits.

## Starting point

The previous delivery is still in the working tree. Preserve it and the ongoing freebench-audit changes separately. Record the starting commit, diff, catalog hash and test results before changing behavior. A clean checkout of the current commit alone omits the new guide and benchmark script. Use the repository SDD workflow for implementation.

The [offline benchmark](router-benchmark.md) covers four workloads and measures route selection. The leaderboard accounted for 62 of 103 page views in the [historical path breakdown](visitor-journeys.md). Conflicting totals prevent a reliable conversion baseline. Start with the leaderboard and coding pages, then validate against fresh search data.

## Committed work

| Day | Priority and deliverable | Acceptance |
| --- | --- | --- |
| Mon | P0 · Establish a repeatable router baseline | Save current Auto, a fixed eligible model and candidate results against the same fixtures. Report task match, eligible route success, fallback recovery, upstream attempts and planner p50/p95. Record unavailable pins separately. |
| Tue | P0 · Fix the highest-impact reproducible routing failure | Add a failing regression first. Improve at least one failing case without losing any previously successful eligible route. If no defect reproduces, ship the replay suite and document the outcome without changing ranking weights. |
| Wed | P0 · Verify the Vercel spending boundary | Keep Gateway discovery-only. Add negative integration tests for provider selection, benchmark enumeration and proxy fallback. No Gateway requests, including when credentials are present in a mock environment. Deliver a cost-control design and simulated ledger tests before any live adapter. |
| Thu | P1 · Shorten the first-run journey | From the leaderboard and coding guide, reach a copyable, task-specific preview within two clicks. Show expected output, which key comes next and a recovery action for an empty result. Preserve the selected task. Keep monthly-credit offers visibly separate from recurring free routes. |
| Fri | P1 · Verify discovery and release readiness | Check the four guides, coding landing page and proxy page for working links, matching canonicals, sitemap membership and usable mobile layouts. Record before/after evidence and a go/no-go decision. No publication. |

If time runs short, defer additional entry points before cutting router or spending tests. Reserve Friday afternoon for regressions.

## Test design

### Router

Extend scripts/benchmark-router.ts, tests/router-v2.test.ts and tests/proxy.test.ts. Use at least 24 deterministic cases across general chat, coding, math, tool use, long context and constrained providers. Include missing keys, unknown context, training restrictions, provider outage, throttling, timeout and no eligible route. Use mocked upstream responses for failures.

- Require zero violations of explicit filters and zero calls for an impossible route.
- Verify that hedges, verifiers and retries share the request attempt limit. A failed verifier must not reset the count.
- For recoverable failures, report successful recoveries over cases with an eligible backup. For exhausted routes, assert a clear terminal reason. Do not count a correct refusal as a routing failure.
- Report timing on the same machine and snapshot. Investigate a repeatable p95 increase above 10%. Avoid a machine-dependent CI cutoff. Defer answer-quality claims to separately approved staging evaluation.

### Gateway safety

Proposed operating ceiling is **$2.50 combined per month** for benchmarks and interactive inference, leaving $0.50 below the requested $3 boundary. The actual allowance this sprint is **$0**. The searchable list is dated evidence, never authority to dispatch a request.

Model a shared atomic reservation before each upstream attempt using integer microdollars and a conservative maximum charge. Account for concurrent workers, retries, hedges, output limits and other billable units. Deny on unknown rates, unverifiable eligibility, insufficient balance, stale usage or unavailable storage. Retain uncertain charges until reconciled. Never fall back to purchased credits.

Test two simultaneous $0.06 reservations at $2.40 used, duplicate settlement, timeout after dispatch, process restart and billing-period rollover. Only one concurrent reservation may succeed. Require documented billing boundaries and isolated credentials or authoritative visibility into other spend before proposing activation. A local counter cannot cap unrelated account activity.

### Acquisition and usability

Follow the [SEO content policy](seo-content-policy.md). Compare the latest two complete 28-day Search Console windows by query and page. Choose one existing page with relevant impressions and weak clicks. If data is unavailable, label the coding-page choice a hypothesis. Avoid creating near-duplicate pages.

Check 360 px and 1440 px widths, keyboard navigation, copy feedback, an empty model search and a no-match route. Execute the copied command against the candidate bundle in a clean temporary directory. Distinguish bundled data from live availability. Verify no horizontal page overflow.

Use the existing opt-in development journey recorder only. Document guide → preview → copy → setup in local QA. Copying is not proof of successful inference. After an approved release, compare organic clicks, impressions and CTR for changed URLs over 28 complete days against the preceding 28. Report counts and coverage gaps. No production tracking changes.

## Exit checks

Run and retain results for the following commands, plus browser evidence and the SDD completion check for the new feature.

```sh
npm run benchmark:router -- --iterations=25
npm test -- tests/router-v2.test.ts tests/proxy.test.ts tests/route-cli.test.ts tests/seo-guides.test.ts tests/journey.test.ts tests/versioning.test.ts
npm test
npx tsc --noEmit --incremental false
npm run lint
npm run build:cli
npm run build
npm run release -- minor --dry-run
git diff --check
```

Use isolated local fixtures for build and browser checks. Record any missing prerequisites. Follow the [release policy](release-versioning.md) to compare the candidate version across the website, CLI, manifests and changelog. A dry run does not authorize a version bump, tag, npm publish, deployment, account change or paid request.

**Defer** live Gateway integration, new providers, a sitewide redesign, outreach and a public release. Revisit live inference only after the spending model passes review and the user authorizes activation.
