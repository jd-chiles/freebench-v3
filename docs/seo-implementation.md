# FreeBench SEO implementation

## December 1 baseline

- Search Console reports owner access for `sc-domain:freebench.org`. The settled Web search window from November 1 through November 28, 2026 has 261 impressions and zero clicks. The `/benchmarks` URL accounts for 150 impressions at average position 5.7, with 33 impressions and zero clicks in the previous 28 days. The two disclosed queries are branded. Search Console suppresses some query rows and recent data can lag, so there is insufficient query evidence for a nonbranded CTR comparison. The saved sitemap evidence capture uses the apex Site scope, which rejects evidence for the `www` sitemap. Direct requests verified `/robots.txt`, `/sitemap.xml`, and the apex-to-`www` 308.
- The live crawl checked 132 sitemap URLs, which returned HTTP 200. All 132 lacked a matching canonical, and 24 other linked model paths returned 404. The repository audit command below checks these cases on a candidate build and after release.
- The supplied Ahrefs analysis reports Domain Rating 18. The report could not verify referring-domain, keyword, or assistant citation totals. Keep those measurements blank until a data source returns coverage.

## Discovery and page ownership

| Intent | Canonical destination |
| --- | --- |
| Compare free LLM API offers | `/` |
| Find an exact model and provider API ID | `/models` and existing model profiles |
| Compare rate limits and access conditions | `/providers`, with OpenRouter and Groq detail pages |
| Find an eligible AI model for coding or tool calling | `/best/coding`, `/best/tool-calling`, `/best/agentic-coding` |
| Configure a coding agent | `/guides/opencode`, `/guides/hermes`, `/guides/kilo` |
| Review benchmark methodology and release evidence | `/benchmarks` |
| Inspect observed availability and download data | `/research/free-llm-availability` |
| Read the latest completed month's inference report | `/research/monthly-inference-report` |

The interactive `/compare` route owns the comparison intent and remains shareable. Add an editorial model pair only after demand and evidence justify a dedicated page. The benchmark topic aliases resolve to the established task rankings. Guide redirects preserve the OpenCode Zen, OpenCode Go, and Kilo CLI intents. Model event histories are preserved in the changelog when an offer no longer has an active profile.

## Evidence and release checks

- Catalog refreshes reuse the hourly sync. Missing offers may be retired when the provider returned a complete, nonempty catalog. Empty or incomplete catalogs and failed fetches retain the previous offers. The listing timestamp reflects when the offering was last confirmed in the catalog.
- FreeBench canaries test short text completions. Provider support declarations, account-scoped quota observations, and endpoint probes have distinct meanings. Live measurements need provider access, elapsed polling time, and known coverage. Model-specific agent or tool reliability still requires a dedicated test.
- The research hub uses observed catalog history and retained probe samples. Archived monthly editions have permanent sitemap URLs. The rolling report uses a dated canonical when it serves a frozen edition and has its own sitemap entry when it serves a newer, unfrozen report. The download endpoints withhold material when the evidence is unavailable. A benchmark release requires exact run IDs for a single suite and seed, a source commit, and public evidence of runtime qualification, calibration and release review. Enter that reviewed release in [benchmark-release.json](../config/benchmark-release.json). The null value withholds the public cohort and its download.
- To check the branded site after a release, run `node scripts/audit-seo.mjs`. Against a local seed build, run `node scripts/audit-seo.mjs --origin http://127.0.0.1:4131 --canonical https://www.freebench.org`. Use Search Console URL Inspection after the new sitemap is reachable and inspect Google’s selected canonical for representative pages.

## Growth measurement

After release, compare two settled 28-day Search Console windows by page, query, and device. Start with `/benchmarks`, the provider comparison, model index, and agent guides. Follow the [content policy](seo-content-policy.md) for query suppression, qualified sessions, competitor overlap, and a fixed assistant citation panel. Use original observations or a reviewed benchmark release as the subject of editorial outreach. Outreach, production release, and index submissions require separate authorization. New measured cohorts, search outcomes, and monthly coverage depend on live data.

## December 1 production verification

- The promoted Vercel deployment passed `node scripts/audit-seo.mjs` against the public host. All 142 sitemap URLs returned HTTP 200 with matching canonicals. No additional model URLs were linked outside the sitemap. Direct controls confirmed the apex redirect, the OpenCode Zen and methodology redirects, and HTTP 404 for an unknown model. [Deployment](https://vercel.com/jdhermesagent-5042s-projects/freebench-v3/Xuv9f6xpF8wPpLtbKzzzEvDv4LWW)
- The November 2026 report appeared in the sitemap and showed catalog coverage on 7 of 30 UTC days. The availability download returned 476 recorded probe samples when checked. The reviewed benchmark download returned HTTP 404 while the release manifest was empty. [November report](https://www.freebench.org/research/monthly-inference-report) · [Availability research](https://www.freebench.org/research/free-llm-availability)
- A public web search spot check surfaced provider directories alongside pages that include measured latency. Use these as candidate comparison pages for the next keyword review. The sample does not measure rankings, keyword overlap, or AI citations. [Benchleader free API comparison](https://www.benchleader.com/free-llm-api) · [LLM Latency free API comparison](https://llmlatency.dev/free-llm-api)

## Historical URL recovery

The Search Console domain property reported 513 impressions and one click from September 1 through November 28, 2026. A follow-up HTTP check found six historical landing pages with related destinations and a 404 on the live host. The follow-up deployment verified that all six now return HTTP 308 to the canonical destinations below.

| Historical URL | Impressions | Destination |
| --- | ---: | --- |
| `/offers` | 20 | `/providers` |
| `/free` | 12 | `/best/always-free` |
| `/workloads/coding-agent` | 14 | `/best/agentic-coding` |
| `/workloads/zero-budget` | 8 | `/best/always-free` |
| `/workloads/research` | 5 | `/best/long-context` |
| `/workloads/tool-pipeline` | 3 | `/best/tool-calling` |

The old orchestrator page had 14 impressions and addressed planning, delegation, and result aggregation. Track it separately until FreeBench has a page that serves that workload. The same applies to removed model URLs without a verified equivalent.

## Benchmark and indexing readiness

- The live [evaluation explorer](https://www.freebench.org/eval) returned 25 stored runs on December 1. Five matched the current FB-Eval v2.1.0 release. Two timed out and three aborted, so the repository’s cohort selector found no complete comparison in the exposed records. This check covers the explorer’s sample. The local anonymous database configuration was unavailable for a full-table read.
- Both monthly reference seeds passed the local grader checks. Run `npm run eval:dry -- --seed=2026-11` or `npm run eval:dry -- --seed=2026-12` to reproduce them. Each seed returned 20 of 20 passing reference answers. Successful workflow status and passing reference answers do not establish a completed provider cohort. [Most recent sweep](https://github.com/jd-chiles/freebench-v3/actions/runs/46485675293)
- The five December attempts exposed by the explorer stopped after 2–9 of 20 prompts. Two included request timeouts and one ended with HTTP 529. The runner’s per-model deadline now covers in-flight requests and retry waits as well as gaps between prompts. A deadline cancellation recorded on the final prompt is classified as a timeout. The fix is local until the benchmark workflow picks up the source changes.
- For a release, record the exact runner commit, suite version and seed. Preserve the result of every selected endpoint attempt, including timeouts and aborts. Keep at least two different models with every required prompt graded under the same setup. Review calibration and the provider’s model identity, free-tier eligibility, and limitations before entering the reviewed run IDs in the manifest.
- The connected Search Console evidence tool returned one saved inspection in aggregate. Its registered host is the apex and it rejected the `www` homepage, benchmark hub and monthly report as beyond that host scope. The saved apex homepage lookup also returned no retained verdict. These results leave Google’s selected canonical and index status for the updated `www` pages unverified.

## Monthly editions

The November 2026 snapshot preserves the production report checked on December 1, including all 13 provider rows and its observation limits. The dated URL and JSON file use the same [edition source](../data/monthly-inference-editions.json). Publish future editions by capturing reviewed totals and provider rows for a completed UTC month. Reconcile provider counts with the report totals and check the saved date range and coverage denominator before adding an edition. Keep each edition tied to its original reporting window so external links continue to cite the intended data.

The follow-up production release passed the public crawl for 142 sitemap URLs. The dated edition is in the sitemap, the rolling page declares the dated canonical, and the JSON download returned the reconciled totals. [Permanent November edition](https://www.freebench.org/research/monthly-inference-report/2026-11) · [Deployment](https://vercel.com/jdhermesagent-5042s-projects/freebench-v3/EGbdcceuYH1vHiNCRXa9vhiALCHj)

## Search demand checkpoint

- From September 1 through November 28, the Search Console property recorded 513 impressions and one click. Only four query strings were available. The two branded queries accounted for 126 impressions, and the other two accounted for three. Most impressions could not be assigned to disclosed queries, so the sample cannot establish nonbranded opportunity or CTR changes.
- Ubersuggest's December 1 global lookup reported search-volume estimates of 9,900 for `free llm api` and 320 for `free ai models for coding`. Its latest returned monthly observations for those queries were September and October, respectively. Neither result had an organic difficulty score. English Google autocomplete also returned variants about endpoints, free tiers, and coding agents. Autocomplete availability alone gives no volume estimate.
- The cached United States result set for `free llm api` was collected October 14. It included [AI Native Studio’s guide](http://ainative.studio/free-llm-api) at position 2 and [Manifest’s model directory](http://manifest.build/free-models/) at position 5. FreeBench did not appear in the 12 organic rows returned for that query. Cached rows were unavailable for the coding and rate-limit queries. This is one historical query comparison. It cannot establish sitewide overlap or present-day rankings.
- Keep the free API and quota intent on `/providers`. The local content change answers when to use a router or a pinned model and links readers to vendor limits and observed probes. Keep coding intent on `/best/coding` and the setup guides. Use the same queries and market in the next cached comparison so changes in results can be distinguished from changes in the sample.

## AI referral baseline and citation checks

Vercel’s production pageview groups for November 3–30, 2026 UTC contained eight pageviews with a named non-AI referrer and 153 without a referrer hostname. None of the three rows matched a known assistant hostname. That is a count of identifiable referrals in the returned rows. Blank hostnames remain unattributed, and ordinary Google or Bing hostnames do not identify an AI answer. Keep counts from this grouped endpoint separate from unique visitors and sitewide totals. [Vercel Web Analytics API](https://vercel.com/docs/analytics/web-analytics-api)

Run the same check with the authenticated Vercel CLI and PowerShell 7. The script reads project-level aggregates, prints counts only, and leaves the local journey recorder independent.

```powershell
./scripts/seo-referrals.ps1 -Since 2026-11-03 -Until 2026-11-30
```

Use a fixed panel for direct citation observations. Test these exact queries on ChatGPT Search, Perplexity web search, Gemini with source links, and Google AI Overviews when an overview appears. Keep the language, market, query text, and mode with each result.

| Query ID | Exact query |
| --- | --- |
| `tools-free-api` | Which free LLM API can I use for tool calling? |
| `openrouter-limits` | What limits apply to OpenRouter free models? |
| `nvidia-free-api` | Which hosted NVIDIA models have free API access? |
| `coding-fallback` | What free coding API can fall back after a 429? |

Record the UTC date, engine, query ID, result status, FreeBench URL if cited, and exact competing URLs if cited. Track a brand mention separately from a linked citation. Calculate FreeBench citation rate against completed answers in that engine’s panel. Record unavailable answers or absent AI Overviews separately. The supplied Ahrefs results were restricted. [Google’s AI search reporting guidance](https://developers.google.com/search/docs/appearance/ai-features)

### December 2 Perplexity baseline

Four fresh searches in the default free Search mode completed. The queries were in English on the signed-in browser. The exact geographic setting was not controlled. FreeBench was absent from all four answers’ linked source lists. This is an observed result for one run of each query in Perplexity. ChatGPT Search, Gemini, and Google AI Overviews remain unmeasured.

| Query ID | Answer status | FreeBench link | Relevant sources seen |
| --- | --- | --- | --- |
| `tools-free-api` | Completed | None | [Plugsky tool-calling comparison](https://plugsky.com/articles/free-ai-api-with-tool-calling), [OpenRouter provider comparison](https://openrouter.ai/blog/tutorials/free-llm-apis-compared/) |
| `openrouter-limits` | Completed | None | [OpenRouter limits](https://openrouter.ai/docs/api_reference/limits), [Requesty rate-limit guide](https://requesty.ai/blog/openrouter-rate-limits-why-they-happen-and-how-multi-provider-fallback-fixes-them) |
| `nvidia-free-api` | Completed | None | [NVIDIA hosted models](https://build.nvidia.com/models), [NVIDIA developer access](https://developer.nvidia.com/blog/access-to-nvidia-nim-now-available-free-to-developer-program-members/) |
| `coding-fallback` | Completed | None | [OpenRouter 429 guidance](https://openrouter.ai/blog/tutorials/llm-api-rate-limits/), [ScriptRun provider limits](https://scriptrun.ai/blog/free-llm-api-providers-limits-and-real-catches) |

The observed sources suggest a gap between FreeBench’s provider limits and its workflow guidance. Preserve those facts on the canonical provider and proxy pages, and use the observed request sample and its coverage as FreeBench’s distinct evidence.

### Ubersuggest tracking

The authorized FreeBench project is configured for English in the United States with OpenRouter and Artificial Analysis as competitors. A read-back confirmed that all four documented questions were saved exactly. Ubersuggest reports a monthly refresh cadence and one AI visibility operation used. The first automated observation is pending. Keep the manual Perplexity baseline separate because the tracked market and collection method differ.
