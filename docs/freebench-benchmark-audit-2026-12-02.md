# FreeBench benchmark and workflow audit

The audit followed external benchmark ingestion, FB-Eval model selection and grading, score publication, and the public leaderboard, research, and social consumers. FreeBench’s external Composite and FB-Eval measure different things. The Composite uses external benchmark sources. FB-Eval scores one model endpoint on a specific monthly seed and suite version.

## Defects fixed

| Priority | Finding | Correction |
| --- | --- | --- |
| High | A deadline or provider failure could turn missing work into a numeric zero. Separate writes could leave run history, metric rows, and model summaries out of step. | FB-Eval requires full pillar coverage for a pillar score and full suite coverage for an overall score. The database records an incomplete run without promoting it. A transaction publishes completed scores together, and an older run cannot replace a newer score. |
| High | Benchmark score rollup relied on unpaged database reads. A row cap could silently remove benchmark evidence from the composite calculation. | Page score, model, and availability reads in a stable order, and accept each metric only from its designated source. |
| High | LiveBench Coding and Agentic Coding mapped to the same metric. A fallback load could also replace a stored score with one from an older release. | Keep Coding distinct while using both categories for Global. Require all release categories for Global and skip rows older than the stored LiveBench release. |
| High | Manual inputs reached the evaluation and benchmark workflow shell. The steps have access to database or provider credentials. | Pass inputs through environment variables and validate and quote evaluation arguments. |
| Medium | Gemini models received a common thinking configuration across API generations. Frontier sweeps could repeatedly regrade valid zeros while overlooking stale scores. | Use generation-specific configuration and prioritize evaluations missing the current version and seed. This request profile is labeled FB-Eval v2.2.0. |
| Medium | Public correlation could mix runs across months and suite versions. A research release could claim a revision without matching stored run evidence. | Compare one current-version seed, report sample size, and verify the approved run IDs, prompt scores, and recorded commit revision before publishing a research cohort. |

The leaderboard protects against legacy incomplete scores when a recent run matches the published score’s version and timestamp. Browse and sort views may still reflect older materialized results outside that evidence window until those records are repaired.

## Staging evidence to collect next

1. **Validate the release and repair plan.** Apply migration 0006 in staging. Replay the Gemini 3 Flash case, then compare the public records with the candidate’s run history and prompts. Inventory historical zero scores by affected revision and run evidence. Recompute or rerun verified bad records while preserving real zeros.
2. **Measure benchmark reliability before comparing ranks.** Use matched prompt IDs and endpoints under a fixed suite, seed, and request profile. Report completion rate alongside quality. Repeat trials and retain token counts, finish reasons, time to complete, and attempts per completed run. Report paired score differences with uncertainty. A high score from a small, selected cohort says little about endpoints that consistently fail to finish.
3. **Check ranking sensitivity.** Measure how ranks change when one external benchmark is missing, an outlying model enters the cohort, or provider order changes. Keep calibration descriptive until a held-out set validates agreement. Separate endpoint availability and quota failure from model task performance.
4. **Verify workflow timing and overlap in staging.** Compare scheduled and manual job run duration, completion, and retry rates. A simultaneous LiveBench upsert can still race after the application reads the stored release. Sync can also calculate the derived agentic score from a snapshot taken before a completed eval publishes. Test both overlaps before relying on cross-workflow consistency.

Production stays read-only for this audit. Real provider replay, staging job timing, and the scope of historical score repair require environment evidence.
