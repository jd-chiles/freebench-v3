# Change log: FreeBench reliability and discovery sprints

- Widened the router's ranked candidate pool independently from its bounded upstream attempt budget and added a total request deadline.
- Replaced Hermes' pinned Groq offline preview with provider discovery, a live proxy command and a disposable file-read check.
- Added strict partial-sync failure signaling to the hourly provider workflow while preserving persisted sync results.
- Recorded current SEO and version baselines; reused existing crawl, canonical and SemVer behavior instead of adding unsupported changes.
