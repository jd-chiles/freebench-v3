# Design: Scheduled sync orchestration failure guard

Status: Draft

Add a pure `resolveSyncFinalStatus` function in `lib/sync/result.ts` which receives the sync error log and whether any provider, benchmark, or pulse result succeeded. No errors maps to `success`; any `source: 'orchestrator'` maps to `failed`; otherwise a successful source maps to `partial`; no successful source maps to `failed`. `scripts/sync.ts` uses this function before persisting the final run. This keeps provider degradation tolerant only in schedule mode while retaining fatal orchestration and persistence errors.

No workflow flags or provider handling change. The existing `shouldFailSyncProcess` continues to return true for `failed`, so scheduled commands remain nonzero on orchestration failures.
