# Design: FreeBench site-wide brand refresh

Status: Specified

## Current system

The Next.js 15 App Router uses Tailwind CSS 4 utility classes throughout the routes and interactive components. The root layout sets a dark zinc background, the global stylesheet opts into dark color-scheme, and many route components use zinc/emerald utilities directly. The shared navbar currently emphasizes internal tools instead of the six reference areas.

## Proposed change

Introduce a light brand palette through the existing Tailwind color tokens so established route and component compositions inherit the refresh consistently. Set light browser controls, page canvas, selection and focus styling, and scrollbar colors. Rebuild the shared navbar around the reference's primary areas, retain the live sync status and existing tool destinations in the footer, and update the shared footer to match. Use a simple FreeBench mountain icon from the already installed Lucide library. Update the main route headings/surfaces only where existing content composition needs correction after the token change.

## Interfaces, data, and trust boundaries

No API, data, authentication, or trust-boundary changes. Route destinations remain unchanged.

## Compatibility and migration

No dependency or data migration. Tailwind utilities stay in place and receive palette values from `app/globals.css`. Existing status colors remain semantically distinct with accessible values.

## Risks and decisions requiring approval

Broad palette remapping can expose route-specific assumptions about dark backgrounds. Review all route families and verify representative rendering at desktop and mobile sizes. Do not publish until the separate release authorization and verification gate are satisfied.
