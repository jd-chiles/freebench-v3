# Retrospective: FreeBench site-wide brand refresh

Tailwind token remapping let the existing route compositions inherit one brand system without rewriting every component. The static build still caught a route-level `useSearchParams` boundary requirement after the catalog reuse, so verify both the rendered route and production prerender output when reusing client controllers.
