# FreeBench reliability and discovery sprints

Status: Approved



## Authorized outcome

## Authorized outcome

Create and begin implementing a prioritized sprint plan that addresses the reported FreeBench product needs: reliable multi-provider free-model routing for Hermes, provider catalog freshness, consistent versioning, sustainable SEO growth, and a clearer user journey. Work remains local until separately authorized for commit or release.

## In scope

- Sprint 1: broaden candidate discovery independently from bounded upstream attempts; provide an all-configured-provider mode for the local router; update and test the Hermes guide.
- Sprint 2: make scheduled sync runs fail visibly on partial provider failures, with clear evidence to diagnose catalog gaps such as Kilo.
- Sprint 3: improve crawl and conversion discovery using measured Search Console findings; define success metrics and avoid changes based on incomplete coverage data.
- Sprint 4: establish one SemVer source of truth and align site/GitHub display after inventorying all version surfaces.
- Sprint 5: improve the highest-friction user journey based on existing product analytics and usability evidence.

## Out of scope

- Deploying, publishing, pushing Git changes, modifying production secrets/accounts, or running paid live inference.
- Guaranteeing provider availability or claiming search traffic growth without measured post-release data.
- Broad redesign or SEO copy expansion without evidence.

## Constraints and existing evidence

- Worktree contains unrelated pre-existing modifications and untracked files; preserve them.
- Current production model endpoint reports version `0.4.0`, 53 offerings and no Kilo offerings. Local Kilo polling discovers 10 free models. The public Kilo catalog endpoint is available without auth.
- Provider sync persists partial status and provider failure counts, but the hourly GitHub sync command does not currently fail on partial results.
- Proxy currently uses `maxFailovers` as both plan breadth and attempt budget, defaulting to six. A previous live Hermes round trip succeeded on attempt six, after five failovers, demonstrating limited headroom.
- Search Console data for `www.freebench.org` is synced through 2026-12-11. Nov 14-Dec 11 shows 1 click / 5 impressions. A Dec 12 sitemap snapshot has 4/150 indexed and 146 not indexed/unknown; this is not sufficient evidence for mass noindexing or a traffic trend.
- Existing user-provided Kilo credential is sensitive. Never print it or place it into the repository or logs.
