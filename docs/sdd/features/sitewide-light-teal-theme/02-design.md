# Design: Site-wide light teal research dashboard theme

Status: Specified

## Current system

FreeBench is an existing Next.js App Router site with Tailwind CSS v4 utilities, local Inter and JetBrains Mono fonts, shared Navbar and Footer, and interactive leaderboard, provider, comparison, research, guide, proxy, status, and evaluation routes. Most surfaces currently use hardcoded zinc and emerald utilities for a near-black theme. The selected user reference shows a light AI research dashboard with deep teal headings, restrained teal actions, cool gray separators, compact rounded data panels, dense tables, and subtle contour lines in hero areas.

## Proposed change

Keep the current framework, fonts, routes, components, and interactions. Re-map the existing Tailwind palette to accessible light surfaces and readable dark text, remap the emerald brand family to teal, set the document to light color-scheme, and add one original contour texture asset to the shared page backdrop. Add subtle card elevation and focus styling through the shared stylesheet. Keep semantic warning, error, and provider identity colors distinct. Apply the same tokens to the shared navigation and footer so the theme covers all routes, not only the six screens visible in the reference.

## Interfaces, data, and trust boundaries

No API, route, database, authentication, provider, analytics, or content contract changes. The contour image is a local static asset and contains no user or external data.

## Compatibility and migration

No migration or new dependency. Tailwind utilities continue to resolve from the installed Tailwind v4 theme. Existing class names retain their behavior but receive the new palette values. Code and configuration examples stay legible on the light theme.

## Risks and decisions requiring approval

Palette remapping can reduce contrast for status colors, syntax examples, and small labels; validate contrast and representative routes at mobile and desktop sizes. The screenshot is a six-screen desktop collage, not a complete responsive spec, so preserve current responsive behavior and adapt its surface language. No approval is required for this reversible visual change.
