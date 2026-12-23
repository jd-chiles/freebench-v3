# Requirements: Site-wide light teal research dashboard theme

Status: Specified

- `REQ-001`: FreeBench pages use the selected light research-dashboard visual system.
  - Acceptance: all rendered routes use the white/off-white canvas, deep teal readable text, teal actions, cool-gray borders, and restrained raised panels while preserving route content and data states.
- `REQ-002`: Shared navigation, footer, controls, data tables, detail surfaces, and status states remain usable and visually consistent with the new theme.
  - Acceptance: active, hover, focus, disabled, success, warning, error, empty, and loading states remain distinguishable; keyboard focus and contrast remain visible at desktop and mobile widths.
- `REQ-003`: Existing product interactions and public behavior remain intact.
  - Acceptance: automated suite, typecheck, lint, production build, browser route smoke, and targeted interactions pass without changed API or route contracts.
