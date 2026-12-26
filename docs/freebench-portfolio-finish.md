# FreeBench · Portfolio finish sprint

**Proposed · One engineer · 10 working days · Six screens**

A visitor can find a free model, inspect its evidence, compare providers and follow a setup guide. The six screens should look like the supplied FreeBench renderings when viewed together and hold up at full size. **Finish Models first.** Use its header, typography, controls and table as the reference for the other five screens.

## Sprint schedule

| Day | Priority | Deliverable | Exit check |
| --- | --- | --- | --- |
| 1 | P0 | Capture the starting views and isolate the light layout. Inventory logo assets, chart fields and missing states. | Six reference crops paired with seed views. Confirm the chart choices below before building them. |
| 2 | P0 | Build the mountain mark, wordmark, navigation, contour artwork and common controls on Models. | Header, type scale, gutters, active state and focus pass the reference comparison. Navigation still reaches every existing tool. |
| 3 | P0 | Finish Models search, filters, sorting and table. | Pass the Models checks below at desktop and phone widths. Save a reviewed screenshot and settle shared styles before expanding. |
| 4–5 | P0 | Build Model Detail and Providers using the same rows, badges and icon sizes. | Demo search → detail → compare and provider search → limits. Check missing scores, stale observations and inactive sponsorship. |
| 6 | P0 | Build Benchmarks using the chart styles established on Detail. | Switching task updates labels, evidence and values together. Validate the unavailable-cohort view. |
| 7 | P0 | Build Research with the chart supported by day 1 findings. | Each summary links to its source. Archive filtering and the single-edition view work. |
| 8 | P0 | Build Guides and the interactive walkthrough. | Filter → choose guide → copy command → open matching full guide. Confirm copy failure is visible. |
| 9 | P0 | Run the full viewport and browser matrix. Fix layout, keyboard and data-state regressions. | Six screens pass the checks below. Recheck the original leaderboard, Compare and Stack Builder. |
| 10 | P0 | Reserve a day for visual corrections, regression reruns and portfolio captures. | Deliver the comparison sheet, full-size views, recorded exceptions and test results. |

Each screen includes responsive styling and tests on its build day. If a checkpoint slips, defer **P1** extras first — additional logo variants, chart hover details and animated transitions. Keep all six routes, truthful data states and the two review days. Re-estimate at day 3 if the shared layout still needs structural work.

## Match the rendering

The source is a 1536 × 1024 montage. Each app interior is roughly 490 × 430 image pixels. Exclude the large panel captions, traffic lights, address bars, window borders and outer shadows from the product. The following CSS values are starting estimates. Calibrate them against the image on day 3.

| Element | Visual target |
| --- | --- |
| Frame | White canvas with a barely cool tint. Center content with roughly 4% side gutters at 1200 px. Match the header and page edges. Use a fine blue-gray divider and minimal elevation. |
| Brand and navigation | Compact teal mountain beside bold FreeBench with “Research Atlas for Free AI” underneath. Five text links — Models, Providers, Benchmarks, Research and Guides. Keep Models active on detail. Dark teal underline for the current section. Search icon at right opens model search. |
| Type | Use the existing Inter and JetBrains Mono files. At the comparison size, try 48–54 px heavy, tightly spaced headings, 22–24 px introductions and 16–18 px table text. Scale down on smaller screens. Use tabular numerals and reserve mono for code and IDs. |
| Color | Start with ink `#062F35`, teal `#006E6C`, pale headers `#EDF6F7`, borders `#CADDE3`, mint `#C7F1D4` for free access and amber `#F8BE55` for limits and score bars. Use dark text on light fills. |
| Detail | Thin, pale cyan topographic curves fade into the upper right behind the introduction. Use one decorative SVG. Keep text clear. Use 1 px rules, 12–16 px panel corners, 56–60 px desktop search fields, pill filters and consistent outline icons. |
| Density | Short introductions, compact rows, restrained gaps. Align score labels, bar ends and timestamps. A recognizable first screen should fit without scrolling at the comparison size. Keep longer evidence and supporting content below. |

Scope the light shell to these six views. Start in [layout](../app/layout.tsx), [global styles](../app/globals.css), [Navbar](../components/Navbar.tsx) and [Footer](../components/Footer.tsx). Keep the existing tools reachable through secondary navigation and retain the sync state, seed disclosure and version. Check direct loads and transitions to dark routes for flashes or unreadable controls. Use local, approved marks with a consistent initials fallback.

### Reference landmarks

Measure from the top left of each **app interior**. These approximate positions come from the supplied montage. Use them to catch excess whitespace or content pushed below the fold before polishing individual pixels.

| Panel | Landmarks in the first viewport |
| --- | --- |
| Models | Header divider at 11% height, search starts at 33%, table starts at 65%. |
| Model Detail | Identity row at 18% height, three-column grid at 44%. Give the center chart roughly 40% of grid width. |
| Providers | Search at 30% height, comparison at 38%, optional support strip near 83%. Let real rows continue when more providers exist. |
| Benchmarks | Task controls near 29% height, chart near 36%, coverage and provenance near 74%. |
| Research | Three summaries near 26% height, chart near 49%, archive near 88%. |
| Guides | Filters near 26% height, starter cards near 38%, walkthrough near 60%. Split steps and code roughly equally. |

## Screen backlog and acceptance

### 1. [Models](../app/models/page.tsx) · /models

**Today** — Alphabetical three-column link grid. The interactive leaderboard lives at `/`.

**Build** — “Explore free AI models”, a full-width search field, task pills, provider/tier/context controls and Reset. Put the count opposite the sort control. Follow with a pale table header and four or more visible rows with model mark, name, provider, tier, context, numeric score with amber bar and update date.

**Pass** — Reuse [filter state](../lib/leaderboard/url-state.ts) and [leaderboard controls](../components/leaderboard/FilterBar.tsx) while keeping every catalog entry discoverable. On the current seed, Reset restores all 16 models. Search “Llama”, filter by provider, sort, reload and open a result. Back restores the selection. A no-match search offers recovery. For multiple providers, show the matching offer and additional count. Keep its tier and limits together.

### 2. [Model Detail](../app/models/%5BcanonicalId%5D/page.tsx) · /models/[canonicalId]

**Today** — Best-route banner and score tiles above a long list of offers.

**Build** — Breadcrumb, model mark, title, access badges, short summary, Compare and star. Arrange API limits and facts on the left, a prominent translucent teal radar in the center and dated evidence on the right. Retain all offers, exact IDs, copy actions and setup below.

**Pass** — Use `/models/llama-3.3-70b-instruct` for seed review. Compare preselects that model. The star persists through [My Stack](../lib/providers/my-stack.ts) and supports removal. Use the five comparable LiveBench fields for coding, reasoning, math, instruction following and data. Show overall separately. Give exact values in text. Fall back to labeled available scores when fields are missing. Never plot missing values as zero.

### 3. [Providers](../app/providers/page.tsx) · /providers

**Today** — A rate-limit table with access terms, listing counts and sighting dates.

**Build** — “Compare free AI API providers”, full-width search, compact logo rows, amber quota labels, example models, supported uses and dated status. Match the cream support strip only when an existing sponsorship is active and disclosed.

**Pass** — Search by provider or model, follow a provider link and verify the displayed quota against its source. Distinguish recurring, trial and harness-only access. A catalog sighting alone cannot support “Operational”. Show stale or unknown status explicitly. [SponsorSlot](../components/SponsorSlot.tsx) leaves no blank space when inactive.

### 4. [Benchmarks](../app/benchmarks/page.tsx) · /benchmarks

**Today** — Three ranking cards, cohort eligibility and reproduction instructions.

**Build** — Task pills above a one-third methodology column and two-thirds results column. Show up to four labeled horizontal bars in teal and gold with coverage and provenance cards below. Keep the source links, eligible downloads and reproduction instructions.

**Pass** — Overview and supported tasks switch to the corresponding ranking data. Check order, units and values against the source, with a zero baseline for bars. Label catalog rankings separately from [qualified FB-Eval results](../lib/research/benchmark-cohort.ts). With no reviewed cohort, preserve the unavailable message and hide its download.

### 5. [Research](../app/research/page.tsx) · /research

**Today** — Four link cards and one [monthly edition](../data/monthly-inference-editions.json). That edition records catalog events. It contains no model score history.

**Build** — A row of three summaries for featured report, availability and latest evidence. Follow with one wide visualization, right-side legend and a searchable archive with a browse-all action.

**Pass** — Use a teal and amber line chart only for comparable dated observations with the same metric and methodology. For the current seed, chart the published additions, removals and quota changes by provider in the same space. Include period, observed days and source. Verify the counts against the edition. Search finds the report by title or month. Clearing it restores the archive. Never interpolate missing months.

### 6. [Guides](../app/guides/page.tsx) · /guides

**Today** — Four coding and credit guides in a two-column grid.

**Build** — Task and provider filters, three starter cards with colored icons, then a wide walkthrough with numbered amber steps on the left and a pale code panel on the right. Keep all guides reachable. Use [reviewed guide content](../app/guides/content.ts) and label tabs for the actual commands available.

**Pass** — Selecting a card updates the steps, code and full-guide destination together. Verify copied text against the selected step. Hide tabs when there is only one example. Keep cost and access cautions visible. An empty filter has a reset action.

## Visual review and definition of done

1. **Compare composition.** Capture the seed build at 1200 × 1050 CSS px, 100% zoom, after local fonts load, with motion and volatile clocks stabilized. Scale each first viewport uniformly to its reference interior. Compare side by side and at 50% overlay. Check header baseline, left gutter, title top, first control or content row and main panel edge. Target each within 2% of the corresponding frame dimension. Record exceptions for real content and disclosure requirements.
2. **Review the details.** Compare type weight, wrapping, logo scale, contour placement, border contrast, row rhythm and chart labels at full size. Fix shared styles before page overrides. Save accepted captures as the regression baseline. A raw pixel score against compressed artwork would penalize legitimate text and data differences.
3. **Check reflow and access.** Extend [browser smoke coverage](../scripts/browser-smoke.mjs) to all six views in Chromium and WebKit at 375, 768 and 1440 px. Require at most 1 px page overflow. Stack panels in reading order, wrap controls and confine any necessary horizontal scrolling to labeled table or code regions. Test at 200% zoom, keyboard-only, visible focus, reduced motion and touch. Require 4.5:1 contrast for normal text, 3:1 for large text and meaningful controls, and text equivalents for charts and status colors.
4. **Exercise failures.** Cover empty, loading, unavailable, stale, long-name, partial-score, denied clipboard and error/retry states where applicable. Preserve URLs, canonical metadata, structured data, evidence links, scoring and routing behavior. Add tests for changed interactions. Run the following against isolated seed data with the repository's browser prerequisites installed.

```sh
npm test -- tests/ui-display.test.ts tests/seo-discovery.test.ts tests/seo-providers.test.ts tests/seo-guides.test.ts tests/research.test.ts tests/benchmarks.test.ts
npm run typecheck
npm run lint
npm test
npm run build
node scripts/smoke-audit.mjs --browser
git diff --check
```

**Portfolio handoff** — Recreate the original 3 × 2 order in a presentation sheet using actual app captures. Include six full-size desktop images, six phone views, an annotated before/after comparison and a short demonstration from model search through setup. Document any outstanding mismatch by screen and reason. Complete the implementation SDD checks separately. No deployment, new data pipeline, paid calls or commercial activation is included.
