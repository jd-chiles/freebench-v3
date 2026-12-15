# Design: FreeBench reliability and discovery sprints

Status: Approved

## Current system

The Gen2 proxy used `maxFailovers` to truncate both the cascade plan and upstream calls. The public Hermes guide pinned Groq and an offline catalog. Sync persisted partial status and provider failures, but the scheduled workflow treated partial completion as success. Search Console for `www.freebench.org` is synced through 2026-12-11; Nov 14-Dec 11 reported 1 click and 5 impressions. The Dec 12 sitemap snapshot had 150 URLs with 4 indexed and 146 not indexed or unknown. The site's package.json already supplies the canonical SemVer consumed by `lib/version.ts` and public API/display code.

## Proposed change

Keep a broad ranked diverse candidate pool independent of the request attempt budget. Default attempt count scales to the configured provider count with a six-call minimum and 32-call maximum. Retain explicit `maxFailovers` configuration. Bound total router work to two minutes and each upstream hop by the existing per-hop timeout. Update Hermes examples to use configured providers and current catalog. Make scheduled sync fail the Actions run after persisting an incomplete sync. Use SEO and journey evidence before making crawl or UI changes; improve the documented first-run path using known Hermes test friction.

## Interfaces, data, and trust boundaries

The proxy API remains compatible. `--max-failovers` is optional and constrained to 1-32. Provider credentials remain local. Sync logs contain provider identifiers and sanitized errors, never credentials. Existing dev-only journey event boundaries remain unchanged.

## Compatibility and migration

The default request budget increases for installations with more than six configured providers. Total processing is still bounded at two minutes. Existing explicitly configured budgets preserve their values. Strict sync changes an incomplete hourly workflow run to failed after its results are persisted.

## Risks and decisions requiring approval

Broader sequential failover may take longer; the total two-minute deadline bounds it. The free-only filter remains opt-in at CLI level and required in the Hermes free-model guide. No paid routes, production credentials, tracking expansion, deployment, release, push or commit are authorized here. Sparse search metrics do not justify mass noindexing or speculative SEO content.
