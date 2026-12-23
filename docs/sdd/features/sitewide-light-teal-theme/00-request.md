# Site-wide light teal research dashboard theme

Status: Specified

## Authorized outcome

Implement the visual styling and theme shown in the user-provided six-screen reference across the entire FreeBench site after the production-readiness candidate was locked in CI.

## In scope

Shared tokens, backgrounds, typography usage, panels, controls, status badges, navigation/footer, and representative responsive routes. Preserve real FreeBench content and interactions.

## Out of scope

New route architecture, data changes, API changes, provider behavior, production deployment, package publication, or changes to the site's information architecture.

## Constraints and existing evidence

The target is the provided desktop dashboard collage at `C:\Users\jdchi\Downloads\ChatGPT Image Dec 22, 2026, 12_35_31 PM.png`. Existing app uses Next.js, Tailwind v4, Inter and JetBrains Mono. The latest PR head is `f57e48f22f4f6e6482b12dae08245db2d876dd9b`; a detached worktree is used to preserve the dirty divergent main checkout. Visual QA must be browser-rendered and responsive.
