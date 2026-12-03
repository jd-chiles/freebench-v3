# Sprint 2 evidence

## Ranking sensitivity

The checked-in demo snapshot contains 16 models. Using the current cohort scoring function and a minimum of two Composite pillars, all 16 qualify in the baseline fixture. Removing Epoch leaves 15, removing LiveBench Global leaves 12, and removing BFCL leaves 13. The top model remains Gemini 2.5 Pro in this fixture, while the next two positions change under some removals.

Adding an ECI-only synthetic outlier changes existing ranks by up to three places. The outlier itself is outside the qualified cohort. The leading score falls from 72.56 to 64.69. This is expected under cohort-wide normalization and means the public score must be interpreted relative to its cohort. Reversing input order leaves the fixture's ranked results unchanged.

`npm test -- tests/benchmark-sensitivity.test.ts` verifies five cases covering ordering, each source removal, and partial coverage. These checks use the same fixed catalog. They do not measure endpoint quality or prove stability for every live cohort.

## Router staging

A deterministic proxy replay recovered after a failed verifier in three upstream calls. Both the prior flow and the corrected flow take three calls for that response sequence. With a three-call limit, the prior flow could consume five calls if verification and fallback both exhausted their allowances. The corrected flow caps all upstream attempts at three. A one-call 429 case preserved the upstream 429 and made no second call.

The context fixture reproduced a route with unknown context satisfying a 64,000-token minimum. The correction requires verified endpoint capacity when the caller explicitly asks for a minimum. Without an explicit minimum, unknown capacity remains eligible. Tests cover GET and POST selection, the models endpoint, and the default MCP request for compatibility.

`node scripts/smoke-audit.mjs` checks the built app on loopback with the local seed data. It checks models, eligible routing, rejection of invalid provider filters, and the eval page. These fixtures measure selection, recovery and call count. They do not measure the quality or timing of live model inference.

## Read-only production checks

- The public models API returned 68 live rows. Its first row and the highest-scoring model with at least two pillars were both `gemini-3-flash`. A direct SQL check against the underlying view still returned `gemini-4-hydrogen` first without an explicit qualification condition. Qualified consumers must apply their own condition and order.
- A read-only SQL check found 30 eval runs. Ten runs across seven models had fewer distinct attempted prompts than expected. None of those ten matched the current non-null published score by model, suite, seed and evaluation timestamp. This check covers missing attempts. It does not prove every historical grade is valid.
- The same project reported 13,727,411 database bytes and 19 connections out of 60 at the time sampled. Peak compute and billing-cycle egress remain unverified. [Supabase egress quotas](https://supabase.com/docs/guides/platform/manage-your-usage/egress) are assessed for the organization.
- The production migration ledger lists `0001` through `0004` and the eval publication RPC is absent. The default branch and last observed passing CI run were on `5f635722e997e59ab4bdb04485c472c29763138b`. GitHub Actions has application secrets and no repository migration secrets. [CI run](https://github.com/jd-chiles/freebench-v3/actions/runs/47037181296)

## Workflow checks

Eight offline workflow scenarios passed using stubs for provider commands. They cover the scheduled sweep default, the manual eval and social ceilings, the direct model path, and both scheduled evals running even if frontier evaluation exits with an error. All eight workflow YAML files parsed and the 27 Bash sections passed syntax validation.

The shared eval queue limits overlap. GitHub Actions supports multiple pending runs when `queue: max` is selected. One workflow runs at a time in this group, and the sweep runs at most two provider jobs within its matrix. [GitHub Actions concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)

## Migration rehearsal

`pwsh -NoProfile -File tests/database/run-sprint-2.ps1` applies migrations `0001` through `0007` to disposable local Postgres. The SQL fixtures verify service-role publication, deny RPC access to public roles, preserve incomplete and stale eval runs in history, and verify two overlapping writers with a confirmed lock order. They also verify that an older LiveBench write changes zero rows and that the guarded cohort write refuses a stale external-score snapshot before updating any model.

The FB-Eval producer now saves a result with one RPC call. The database derives the agentic score from current inputs under the model lock. The producer no longer reads the model and external score rows for every completed run. The benchmark producer no longer fetches LiveBench release history before writing. The database guard is authoritative and reports the actual count of affected rows.
