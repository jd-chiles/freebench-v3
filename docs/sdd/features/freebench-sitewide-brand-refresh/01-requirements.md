# Requirements: FreeBench site-wide brand refresh

Status: Specified

- `REQ-001`: The entire site uses a coherent light research-atlas theme.
  - Acceptance: shared shell and all route content render with light surfaces, dark teal readable text, consistent borders, and teal accents; no route retains the old dark page canvas.
- `REQ-002`: Primary navigation reflects the six user-facing areas in the reference.
  - Acceptance: Models, Providers, Benchmarks, Research, and Guides are directly reachable from the shared desktop and mobile navigation, with current-route indication and accessible names.
- `REQ-003`: Existing product behavior remains usable at desktop and mobile widths.
  - Acceptance: typecheck, lint, tests, and production build pass; representative route rendering shows no horizontal page overflow at desktop and mobile viewports; key links, filter controls, and table content remain available.
