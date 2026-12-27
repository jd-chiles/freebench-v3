# FreeBench portfolio review

Open [the six-screen review sheet](index.html). It presents the six routes in the supplied rendering order, with linked desktop captures at 1200 × 1050 CSS px and phone captures at 375 × 812 CSS px. The images were generated from the production build with bundled seed data, local fonts, reduced motion, and Chromium:

```sh
npm run build
node scripts/capture-portfolio.mjs
```

The reference is the image supplied in the project conversation. It is not a repository asset, so an exact side-by-side overlay is not included. The images are viewport captures; longer evidence and guide content continue below them.

## Before / after annotations

| Screen | Before the sprint | Current capture and reference exception |
| --- | --- | --- |
| Models | Alphabetical model link grid. | Search, filters, sorting and evidence table now match the reference structure. The real 16-model seed is shown instead of the four illustrated rows. |
| Model Detail | Score tiles and access offers led the page. | The model profile, score chart and access data use the light theme. Actual seed fields and five listed offers make this page taller than the illustrated panel. |
| Providers | Rate-limit table with access terms. | Searchable, source-linked comparison follows the reference spacing. Catalog sightings are labeled as evidence, not live operational status; no inactive sponsor strip is shown. |
| Benchmarks | Ranking cards with separate cohort details. | Compact chart and methodology blocks use the reference colors. The chart shows supported coding scores; unreviewed FB-Eval results remain unavailable. |
| Research | Report links with one monthly catalog edition. | Summary cards and catalog-change chart follow the reference composition. No model-score trend is drawn because the edition has no score history. |
| Guides | Static two-column guide links. | Filters, cards and selectable walkthrough follow the reference composition. Steps and commands use reviewed guide content, so their length differs from the illustration. |

## Walkthrough

Open `/models`, search **Llama**, choose a result, inspect its model detail and access offers, then use **Compare this model**. Open `/guides`, choose a guide card, select a step, copy an available command, and follow **Full guide** for the complete setup. The seed is historical, so current quota and availability must be checked at the linked provider source.

## Remaining verification

Chromium viewport, keyboard focus, and a 200% CSS zoom reflow check passed. WebKit cannot launch on this host because its native libraries are missing. Browser UI zoom, contrast measurement, and assistive technology review remain open in TASK-007 of the SDD plan.
