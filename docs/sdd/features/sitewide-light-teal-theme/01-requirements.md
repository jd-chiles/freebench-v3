# Requirements: Site-wide light teal research dashboard theme

Status: Specified

- `REQ-001`: The supplied six-screen FreeBench rendering is the visual source of truth for the Models, Model Detail, Providers, Benchmarks, Research, and Guides experiences.
  - Acceptance: those routes reproduce the reference's shared brand header and navigation, compact research typography, section hierarchy, search/filter controls, dense tables, raised panels, evidence cards, score visualizations, restrained teal/amber status colors, cool-gray borders, and pale contour treatment. The implementation uses current FreeBench data and does not paste the screenshot as a page image.
- `REQ-002`: The visual system is applied consistently across the entire site, including shared navigation/footer, remaining routes, interactive controls, and all data states.
  - Acceptance: desktop layouts match the reference's density and hierarchy; mobile layouts remain readable without hidden critical controls or horizontal page overflow. Active, hover, focus, disabled, success, warning, error, empty, and loading states remain distinct and accessible.
- `REQ-003`: Existing product behavior, data provenance, and public route/API contracts remain intact.
  - Acceptance: search, filters, sorting, navigation, compare/pin actions, provider details, charts, and guide links work with real FreeBench data; automated suite, typecheck, lint, production build, browser route checks, and targeted interactions pass without fabricated metrics or changed API contracts.
