# Change log: Scheduled sync orchestration failure guard

- Added `resolveSyncFinalStatus` to distinguish provider degradation from fatal orchestration failures.
- Changed sync final status so an ISR revalidation exception is persisted as `failed` even if providers/sources had partial success.
- Added tests proving provider-only partial remains `partial` and orchestrator error remains `failed` in schedule mode.
