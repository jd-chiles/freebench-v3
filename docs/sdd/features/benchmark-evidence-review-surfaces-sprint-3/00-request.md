# Benchmark evidence review surfaces

Status: Draft

## Authorized outcome

Add a reviewable FreeBench research surface for the pinned LiveBench 2.0 shadow snapshot from Sprint 2. Show category results and raw model identities, expose model-match coverage and source attribution, and make the evidence export downloadable.

## In scope

- Add a research page and research index link for the dated LiveBench 2.0 snapshot.
- Display source category observations by raw model ID, with explicit matched/unmatched state and canonical identity when mapped.
- Show snapshot/retrieval date, row and model coverage, source link, license attribution, and a JSON download.
- Keep benchmark-only model identities visible on this research surface without adding them to provider listings or route selection.
- Add deterministic view-model tests and update metadata/sitemap as appropriate.

## Out of scope

- Applying the evidence migration or reading/writing production database data.
- Changing existing scores, leaderboard, API, model catalog, provider listings, or router behavior.
- Calling the observed category values a FreeBench composite or combining the one source with other benchmark families.
- Adding guessed aliases, model descriptions, or claims that FreeBench independently ran LiveBench.
- Publishing/deploying the site or changing production configuration.

## Constraints

- Use only the frozen Sprint 2 export for this page so it remains reviewable and reproducible.
- The snapshot source is LiveBench 2.0 release `20261216`; attribution is CC BY 4.0.
- Display missing cells as unavailable, never as zero. A numeric zero is a valid observed value.
- Preserve unrelated dirty workspace files.
