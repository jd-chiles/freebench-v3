# Design
Use the existing Next.js app, Tailwind v4, Inter, Lucide and seed/catalog query layer. Add a scoped visual shell for the six target routes, with a shared pale surface, teal navigation and small SVG contour decoration. Preserve the dark experience on tools outside the target routes.

Implement in the sprint order. Models establishes search and catalog rows. Model Detail, Providers, Benchmarks, Research and Guides adopt shared spacing and controls. Prefer existing query/state logic. Do not add dependencies or present invented provider status, benchmark time series or unsupported limits. Keep both desktop and narrow layouts semantic and keyboard-operable.

Risks: sharing the root navbar/footer affects non-target routes; scope colors and active navigation by route. Research has one catalog-change edition and no model score history. Provider catalog sightings are not operational probes. Use real source fields and explicit unavailable states.
