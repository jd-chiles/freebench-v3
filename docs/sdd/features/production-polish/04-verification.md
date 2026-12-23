# Verification plan: Production polish

## December 14 baseline

GitHub main and local HEAD both point to e44f34f. The last 100 Actions runs included 14 successful CI runs, 26 successful hourly syncs, 17 successful benchmark syncs and 20 successful social runs. Failures included 17 of 20 [standard evaluations](https://github.com/jd-chiles/freebench-v3/actions/runs/49311432863), both [weekly sweeps](https://github.com/jd-chiles/freebench-v3/actions/runs/49178621975) and one [npm publication](https://github.com/jd-chiles/freebench-v3/actions/runs/46958137761). See [prior diagnosis](../workflow-reliability/06-release.md). These precede local fixes.

Public GETs returned 200 for the 15 top-level pages listed below, two API endpoints, sitemap.xml, feed.xml, llms.txt and four sample detail pages. API v0.4.0 returned live data, 53 default models and 106 with include_unhealthy=true. The sitemap included 106 models and 16 provider pages. Counts are observations, not permanent requirements. HTTP success does not verify interaction or persistence.

## Required evidence

| Requirement | Exercise | Pass condition |
| --- | --- | --- |
| REQ-001 | Clean Ubuntu install, lint, typecheck, tests, build, smoke and workflow validation | All pass on one SHA without local files or production credentials. Record CI link and prior rollback SHA. |
| REQ-002 | /, /models, /providers, /best/agentic-coding, /models/gemini-2.5-flash, /providers/openrouter, /compare | Search, filter, clear and navigate back. Compare up to four models, reject fifth, remove and reload shared link. Correct model, score and provider retained. |
| REQ-002 | /stack, /proxy, /guides, /guides/opencode, GET and POST /api/v1/route | Preview a prompt, change provider constraints, copy and parse config, exercise no eligible route, invalid input, timeout and retry. No unsupported fallback or secret leakage. |
| REQ-002 | Provider-auth and streamed route failures | Pollinations is not auto-detected or emitted in generated credentials without `POLLINATIONS_API_KEY`; a keyed request uses its current OpenAI-compatible endpoint. Copy describes only pre-response failover and states provider privacy boundaries. |
| REQ-002 | Every critical path at 375, 768 and 1440 px, Chromium and WebKit | Keyboard focus visible, menus close and return focus, labels and errors announced, no clipped actions or viewport overflow. Empty search results recover through reset; a delayed route remains usable. Save screenshots and console errors. |
| REQ-003 | Newsletter, report-429, report-health in isolated staging | Compare responses and UI with stored rows for success, duplicate, RLS denial, missing config, malformed input, rate limit and retry. No false confirmations or duplicate success events. |
| REQ-004 | /eval, /benchmarks, /methodology, /research, monthly and availability pages, three research APIs | Reconcile displayed scores, sample sizes, dates and downloads with fixture records. Incomplete results never replace complete scores. Unknown editions and IDs return correct errors. |
| REQ-004 | /pulse, /status, /social, /changelog, /api/v1/models, sitemap, feed, llms.txt and provider redirects | Crawl internal links, validate feeds and destinations, check source timestamps against schedules. Degraded source visible. Draft previews cause no publication. Historical eval runs for models absent from the active catalog must not link to missing model pages. |
| REQ-005 | Scheduled jobs, provider credential fixtures, tier-filter regression and staging failure injection | Distinct batch status and coverage, last fully successful sync timestamp, no silent failed sync, no score on incomplete evaluation, recurring always-free evaluation only, no unbounded retries. `--allow-empty` accepts no-eligible batches but selected candidates with zero completions fail. Compare completed scores and empty batches as well as job status. |
| REQ-006 | CLI, MCP, proxy and release paths | Packed binaries start, MCP initializes and lists tools, mock 429 fails over within deadline. Dry run succeeds. Unauthorized migration, publication and revalidation fail safely. |

## Local commands for implementation

Run npm ci, npm run typecheck, npm run lint, npm test, npm run eval:dry, npm run benchmark:router -- --iterations=25, npm run build:cli, npm pack --dry-run ./packages/cli, npm run build, node scripts/smoke-audit.mjs and git diff --check. Add browser results, workflow validation and staging evidence separately. The prior 214-test result belongs to the earlier local candidate.

