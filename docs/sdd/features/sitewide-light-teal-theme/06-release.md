# Release record: Site-wide light teal research dashboard theme

Status: Pending

Status stays Pending until the theme is implemented, all checks pass, browser visual QA has no actionable P0/P1/P2 findings, and the review diff is scoped. This visual change does not authorize publishing or production deployment.

## Observable change

Shared global styling now presents a light off-white canvas, deep teal brand/text palette, cool-gray surfaces, restrained card elevation, a subtle contour texture, light color-scheme controls, and explicit focus rings. No product routes, APIs, data, or interactions changed.

## Requirement and evidence summary

The complete unit suite (250 tests), lint, typecheck, and production build passed. Browser route/interaction checks passed before the last semantic text-token correction. The final visual capture timed out, leaving screenshot comparison and responsive review incomplete; see `design-qa.md`.

## Compatibility, configuration, security, and migration notes

The change adds one local static decorative image and no dependency, configuration, API, or database changes. It preserves existing page structure and browser behavior.

## Limitations

Do not publish this theme candidate until final browser screenshot comparison and responsive visual review pass. It is isolated in a detached worktree at the latest green PR head; the user's primary dirty checkout and PR were not modified.
