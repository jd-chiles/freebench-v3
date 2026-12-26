# FreeBench site-wide brand refresh

Status: Specified

## Authorized outcome

Replace the stale dark FreeBench interface with a coherent, responsive site-wide visual system grounded in the user's six-page reference image: a light research atlas with dark teal typography, restrained teal accents, clear data surfaces, and shared navigation for the model catalog, providers, benchmarks, research, and guides.

## In scope

- Apply the new visual system to all existing routes, including shared navigation and footer.
- Align the six reference areas (models, model detail, providers, benchmarks, research, guides) with their depicted hierarchy and surface treatment while preserving current route content and behavior.
- Make desktop and mobile layouts legible and keyboard accessible.

## Out of scope

- Rewriting data, scoring, provider integrations, or route behavior.
- Publishing a production release as part of this visual change; release remains gated on verification and the production workflow.

## Constraints and existing evidence

- The user supplied the visual reference image in this conversation.
- The working tree already contains changes to the independent `freebench-audit` SDD evidence files; preserve them.
- Current shared theme is dark zinc/emerald in `app/globals.css` and `app/layout.tsx`; shared navigation is in `components/Navbar.tsx`.
- Repository, Google Drive, GitHub, and Slack searches found no additional FreeBench brand guide. Use the supplied reference as the source of truth.
