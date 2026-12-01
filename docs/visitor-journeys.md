# FreeBench visitor journeys

## Historical production activity

Vercel Web Analytics API, November 2–29, 2026 UTC, production. Exact-path breakdown contains **103 recorded page views**. Vercel's separate count endpoint returned 55 page views and 20 visitors for the same request window, fewer than the homepage row alone. The grouped referrer breakdown also contains 103 views. Use the grouped views as a descriptive baseline and withhold sitewide unique visitors and rates until the discrepancy is reconciled. The daily breakdown returned activity on November 25–29 only. Earlier zero rows could reflect measurement coverage. [Vercel Web Analytics API](https://vercel.com/docs/analytics/web-analytics-api)

| Viewed page or family | Page views | What this shows |
| --- | ---: | --- |
| Leaderboard | 62 | 60% of the exact-path views. Main surface for clarifying free tiers and exposing task links. |
| Stack Builder | 9 | Most viewed tool beyond the leaderboard. Prioritize configuration copy and download measurement. |
| Task pages | 8 | Six agentic coding and two general coding. Inspect both journeys separately. |
| Model detail | 5 | Four exact model paths. A recorded DeepSeek V4 Pro view corresponds to a path currently returning 404. Its historical response status is unknown. |
| Status, Changelog and Pulse | 10 | Four, four and two respectively. Broken historical links interrupt these discovery surfaces today. |
| Compare, FB-Eval and Auto-Router | 8 | Three, three and two respectively. |
| Provider details | 1 | OpenCode. Provider search pilots need a longer baseline. |

The grouped referrer report shows **98 views with no recorded hostname** and **5 with Vercel as referrer**. Blank referrers may include suppressed referral data, direct traffic or navigation within the site. They cannot be attributed to search or AI. Vercel returned HTTP 402 for custom-event access. No raw ordered historical sequence was available, so landing pages, next clicks, abandonment, time to action and conversion rates remain unknown. [Vercel data and referrer behavior](https://vercel.com/docs/analytics/using-web-analytics)

## Local instrumentation

Set `NEXT_PUBLIC_LOCAL_JOURNEYS=1` before starting `npm run dev`. Open the site in a test tab and inspect `JSON.parse(sessionStorage.getItem('freebench:journey:v1') ?? '[]')` in its developer console. The recorder is development-only. It retains up to 200 action rows in that tab and starts a visit after 30 minutes of inactivity. Each row records a random visit ID, ordered step, observation timestamp, elapsed time, landing page family, current page family and a coarse referrer category. Public model, provider and task IDs are included where the app supplies a verified entity. There is no cross-device or cross-tab join. Closing the tab ends the trace.

| Journey | Observable steps | Outcome semantics |
| --- | --- | --- |
| Pick a model | Page view → search used or filter changed → model inspected | Search presence and preset selections are recorded. Search text, snippets and input values stay out of the trace. |
| Compare models | Compare opened → comparison page → model added or removed → share link copied | Compare opened is the leaderboard action. A view can also enter directly. |
| Connect to a provider | Model or provider page → snippet format selected → copy success or failure → provider handoff | Handoff measures the click. Provider signup and first inference occur off-site. |
| Configure local routing | Proxy or stack view → setup copied or stack download requested | Download denotes browser initiation. Local installation and execution are outside the web journey. |
| Subscribe | Page view → newsletter accepted or failed | Record the outcome without email or server error text. |

The Edge smoke test verified one five-step visit across leaderboard, model search, Auto-Router, successful command copy and Stack Builder. The stored steps used one visit ID and preserved their order. The search text was absent from the trace.

For production reporting, send an approved, minimal event set to a configured collector and establish access and retention before release. Join within visits by ID and sequence. Start with paths from landing → discovery → qualifying action, break down by landing template, source and device, and show step counts, previous-step conversion and median time to action. Publish repeated action counts separately from unique visits. A browser trace is a usability observation and should never be counted as production traffic.
