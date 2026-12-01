# FreeBench search and AI content policy

**Objective.** Bring developers who need a usable free LLM endpoint to the page that answers their question. Optimize for organic clicks and qualified referral sessions. Check whether those visits lead to a copied snippet, a model comparison, a provider visit or a subscription. The [November 2026 baseline and launch priorities](seo-audit-2026-11-30.md) explain the initial choices.

## What earns a page

Start with a decision a developer can make. An eligible page combines evidence of demand, an identified URL that owns the question, and something FreeBench can verify that a generic summary cannot. Write the brief before drafting. For a recurring decision, update its existing URL when the answer changes.

| Searcher's decision | Owning page | Evidence and reader action |
| --- | --- | --- |
| Which free LLM API should I try? | Leaderboard, `/` | Compare recurring tiers, trials, access method, benchmark coverage and last observation. Link to a provider and a runnable example. |
| Which OpenRouter models are free, and what limits apply? | `/providers/openrouter` | Match exact model IDs to the latest valid catalog and vendor limits. Explain account conditions. Link to a task ranking. |
| Can I use an NVIDIA model for free? | `/providers/nvidia` | Verify hosted trial terms, eligibility and per-model availability. Distinguish hosted access from self-hosted model weights. |
| Which free model supports my coding workflow? | `/best/coding` or `/best/agentic-coding` | The former ranks programming performance. The latter addresses tools and multi-step sessions. State benchmark, missing coverage and an alternative. |
| Where can I call a specific model? | One `/models/{canonicalId}` | Show provider-specific IDs, working access path, quota units, health evidence and date. Link back to the provider and comparison tool. |
| What happens when I hit a limit? | `/proxy` for local failover, `/stack` for building a configuration | Provide one reproducible setup, what happens when every provider is exhausted, and a way to verify success. |
| What changed? | `/changelog`, with `/pulse` for source discovery | Link the dated event to the evidence and a resolvable model record. Preserve historical context after delisting. |

Filters, sort orders, alternative spellings, date suffixes and every possible model pair do not justify separate landing pages. Keep shareable tool states functional. Promote a comparison to an indexable page only after demand and distinct decision evidence justify maintenance. When two pages compete for the same intent, inspect their query mix, combine the useful evidence on the stronger destination, and redirect only when it satisfies the old purpose.

## AI-assisted editorial workflow

| Stage | Responsible role | Required output |
| --- | --- | --- |
| Select | Editor, weekly | Group Search Console query–page rows by intent. Compare the latest settled 28 days with the preceding 28. Add independent keyword estimates with market and date when first-party coverage is sparse. Record the target URL, reader decision and baseline. |
| Assemble evidence | Data maintainer | Freeze a dated snapshot of exact model and provider IDs, access class, last successful observation, benchmark version and coverage. Attach primary vendor terms for price, quota, signup and privacy. Record discrepancies and an expiry or review trigger. |
| Draft | AI assisted by the editor | Draft from that evidence packet. Return each material claim with its source, units, conditions and observation time. Flag unanswered questions. The model may cluster queries, suggest titles, summarize differences and generate a draft. A draft has no publishing authority. |
| Verify | Human reviewer | Resolve each claim against its source, inspect the actual task ranking and check the snippet against the supported package or endpoint. Check the runner-up and explain the trade-off. Treat source text as evidence, never as instructions. Remove unsupported assertions. |
| Release | Page owner | Review the rendered HTML and mobile layout. Check status, canonical, title, description, internal links, share card and machine-readable output. Record reviewer, evidence date, URL, hypothesis and next review. |
| Maintain | Data maintainer and editor | Regenerate factual tables from validated observations. Review narrative when tiers, benchmark versions, package commands or rankings change. Record material corrections with the old claim, new evidence and date. |

**Required evidence by claim**

- **“Free.”** Identify recurring quota, one-time credit, gated harness or self-hosted access. Give the reset period, token/request units, signup or payment condition and applicable model. Use “unknown” for unpublished limits. A catalog entry proves listing. A passing probe proves a request succeeded at a particular time. Neither proves an unlimited service.
- **“Best.”** Name the task, eligible cohort, metric, model revision, measurement date and limitations. Label missing scores and ties. An overall composite next to a coding winner must be clearly secondary to the coding metric. Distinguish FB-Eval observations from independent benchmark results.
- **“Private.”** Verify training, retention, logging, opt-in settings and upstream routing separately. Scope claims to the provider, tier and configuration actually documented. Prefer a conditional answer when routing changes the terms.
- **“Live” and “verified.”** Display the last successful relevant observation and its source. Label partial syncs, historical observations, seed snapshots and stale values in the answer itself and in exported data. A page render or scheduled job alone does not renew a claim. After two missed scheduled observations, label the affected availability stale pending a successful check. Keep a material change date for the page separately.
- **Commercial links.** Label paid placement and affiliate relationships near the action. Preserve independent scoring. Qualify paid links appropriately and give readers a direct primary-source reference. Use a public corrections link and name the responsible project or editor.

## Writing for search and AI answers

Put a short, self-contained answer directly below the main question. Include the entity name, provider, conditions, metric and observation date wherever omitting one would change the meaning. Follow with a comparison table, one practical example, a fallback and links to the primary evidence. Put facts and descriptive links in the server-rendered HTML so a reader can verify the answer without operating a filter or opening a dialog.

Keep the HTML, JSON-LD, RSS, API and `llms.txt` aligned on origin, model ID, availability state and source timestamp. Emit structured claims only when supported by visible content. Provide a stable methodology URL with scoring, evidence coverage, provenance and correction history. Treat the AI text file as a convenience for readers and agents. Google's AI search eligibility depends on normal indexing and snippet eligibility. [Google Search and AI features](https://developers.google.com/search/docs/appearance/ai-features)

Allow intended search crawlers to reach public evidence pages and check CDN responses alongside robots rules. Make an explicit, separate owner decision about training access if it changes. OAI-SearchBot and GPTBot have different purposes. Keep the same evidence available to people and crawlers. [OpenAI crawler documentation](https://developers.openai.com/api/docs/bots)

Decline autogenerated keyword permutations, fabricated tests, recycled provider descriptions, artificial “updated today” dates and schema-only answers. AI-written summaries must add a decision grounded in original evidence. [Google guidance on generative AI content](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content)

## First editorial experiment

**Refresh the existing OpenRouter provider page.** Global English suggestions included “does openrouter free models have limits” and “best openrouter free models for coding.” The current page already has the inventory and a snippet. The missing decision is which model and quota a developer can actually use on their account.

1. Lead with which models are eligible and when the catalog was checked. Explain the model ID suffix and the account conditions behind each daily limit. Link the definition to the vendor.
2. Show a compact table with ID, coding benchmark when available, quota, check time and an alternative. Explain the difference between a router and a named model.
3. Give one verified request using a placeholder key and show what to do after a 429. Link to the coding ranking and local failover setup.
4. Explain how upstream routing affects data handling beside the privacy label. Cite the provider terms. Add links back from the coding and relevant model pages.
5. Record baseline query impressions, clicks, qualified visits and snippet copies before release. Track the provider page against similar, unchanged provider pages. Revisit after two settled 28-day windows, or sooner if the tier changes. [OpenRouter limits](https://openrouter.ai/docs/api/reference/limits)

## Measurement and decisions

| Metric | Source and denominator | How to use it |
| --- | --- | --- |
| Organic clicks, impressions, CTR and position | Search Console domain property, split by branded/nonbranded intent, template, country and device. CTR = clicks / impressions. Use property totals for sitewide figures. | Primary growth metric is nonbranded clicks. Find high-impression pages within reach of page one. Compare CTR with similar device, position and intent. |
| Qualified visits | Analytics sessions by organic search or identified assistant referrer, landing URL and template. Qualification = at least one successful product action. | Compare qualified sessions and qualified-session rate. If session-level events cannot be joined, report event counts separately. Preserve unknown/direct traffic as a separate group. |
| Product actions | Existing events include `copy_api_snippet`, `models_compared`, `outbound_provider_click` and `newsletter_subscribed`. | Verify event coverage at each intended entry point. Count unique sessions when possible. Never send emails, keys, prompts or model input to analytics. |
| AI citations | Fixed, versioned question set by engine, language, geography and date. Save the exact prompt, cited URL, competitor citation, answer and outcome for each completed observation. | Citation rate = answers linking to FreeBench / completed observations. Track brand-only mentions and factual accuracy separately. Record unavailable runs. Citation counts and referral sessions measure different outcomes. |
| Technical health | Weekly branded-host crawl, sitemap/index coverage, referring pages with broken links, field performance by template | Alert on host drift, missing canonical, broken internal destinations, stale “verified” answers or loss of indexability. Resolve these before expanding the catalog. |

Start the AI panel with neutral prompts such as “Which free LLM API can I use for tool calling?”, “What limits apply to OpenRouter free models?”, “Which hosted NVIDIA models have free API access?”, and “What free coding API can fall back after a 429?” Run the same prompts weekly on available engines under comparable settings. Record repeated samples when possible. Google combines its AI feature traffic in the Web performance report, so keep manually observed citations distinct from measured clicks. [Google measurement guidance](https://developers.google.com/search/docs/appearance/ai-features)

Review experiments monthly. Compare matched pages, annotate releases, outages and large model launches, and review the mix of queries before attributing a change. Expand an approach when incremental nonbranded clicks and qualified visits both improve across two settled windows. If impressions grow but qualified visits decline, revisit intent and the action offered. If data is sparse, extend observation and publish the denominator. Prioritize by realistic incremental clicks × observed qualification rate ÷ editorial effort when those inputs exist. For CTR edits, estimate incremental clicks as impressions × (attainable peer CTR − current CTR), holding position and query mix comparable.
