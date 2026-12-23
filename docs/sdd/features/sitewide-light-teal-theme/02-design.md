# Design: Site-wide light teal research dashboard theme

Status: Specified

## Current system

FreeBench is an existing Next.js App Router site with Tailwind CSS v4 utilities, local Inter and JetBrains Mono fonts, shared Navbar and Footer, and interactive leaderboard, provider, comparison, research, guide, proxy, status, and evaluation routes. Most surfaces currently use hardcoded zinc and emerald utilities for a near-black theme. The selected user reference shows a light AI research dashboard with deep teal headings, restrained teal actions, cool gray separators, compact rounded data panels, dense tables, and subtle contour lines in hero areas.

## Reference layout to reproduce

The attached 1536×1024 reference is a six-screen desktop collage. It defines six page compositions, not only a palette:

1. Models: brand header; page title and short description; wide search; task chips; provider/free-tier/context filters; result count and sort control; compact table with model, provider, tier, context, benchmark score, and update date.
2. Model detail: breadcrumb; model name and provider/status metadata; compare and save actions; a three-panel information row for API access, benchmark profile, and evidence; a model-at-a-glance card; and a readable radar visualization.
3. Providers: title and description; search; compact provider comparison rows with free tier, models, best-for, and operational status; a clearly disclosed referral panel.
4. Benchmarks: title and methodology summary; category chips; a two-column measurement/result section with horizontal score bars; methodology, coverage, and provenance panels.
5. Research: title and description; featured report, availability snapshot, and latest-evidence cards; a labeled model-score visualization; searchable report archive.
6. Guides: title and description; task filters and provider selector; three onboarding cards; a featured step-by-step guide with numbered steps, language tabs, code sample, and links to related guides.

The shared header is white, compact, and full width. It shows the FreeBench mark and small subtitle on the left, five text navigation links with a thin teal active underline, and search at the right. Main titles use bold deep-teal sans-serif type. Content uses restrained teal controls, pale tinted callouts, thin cool-gray borders, modest corner radii, white panels, compact tables, and subtle contour lines behind hero areas. Provider and status colors remain semantic. The source image dimensions are 1536×1024; the six browser frames are approximately 494×460 CSS pixels at the collage scale.

## Proposed change

Keep Next.js App Router, current data queries, route URLs, local Inter and JetBrains Mono fonts, and existing product capabilities. Replace the current app-oriented top navigation with the reference's Models / Providers / Benchmarks / Research / Guides navigation while retaining Auto-Router, Stack Builder, FB-Eval, Compare, Model Pulse, and Status in the footer. Implement each reference composition in its existing route, reusing real FreeBench model/provider/evidence data and keeping existing detail content below the designed summary where needed. Add small reusable research-dashboard primitives for badges, filter chips, compact tables, evidence cards, and data-backed score charts. The shared stylesheet supplies only shared tokens and backdrop treatment; page layout and hierarchy belong in route components.

The contour texture is a local static asset. Do not use the screenshot as a background, do not replace real data with invented values, and do not represent a chart as decorative CSS art. Charts must render actual selected FreeBench scores with text/table alternatives. Use library icons and existing provider identity metadata; do not hand-draw logos.

## Interfaces, data, and trust boundaries

No API, route, database, authentication, provider, or analytics contract changes. The route compositions may reorganize existing explanatory content, but must retain accurate provider classifications, benchmark provenance, evidence timestamps, access disclosures, and all existing destinations. The contour image is a local static asset and contains no user or external data.

## Compatibility and migration

No migration or new dependency. Tailwind utilities continue to resolve from the installed Tailwind v4 theme. Existing class names retain their behavior but receive the new palette values. Code and configuration examples stay legible on the light theme.

## Risks and decisions requiring approval

Page-level redesign can hide important existing functions or make the new header navigation strand Auto-Router/evaluation users; preserve those links in secondary navigation/footer and test key interactions. Use only real data in provider status and chart labels. Match responsive behavior to the same content hierarchy rather than shrinking desktop tables until text is unusable. Validate focus and contrast across both the six reference pages and router/evaluation experiences. No approval is required for this reversible visual change.
