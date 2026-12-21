# Release record: Scheduled sync orchestration failure guard

Status: Ready

## Observable change

A provider-only partial sync remains tolerant in scheduled mode. An ISR/cache revalidation exception is classified and persisted as `failed`, so the process exits nonzero even if some provider work succeeded.

## Requirement and evidence summary

All requirements `REQ-001` to `REQ-003` are implemented. Full tests passed (34 files, 231 tests), typecheck, lint, build, and SDD complete gate passed.

## Compatibility, configuration, security, and migration notes

No workflow flags or provider behavior changed. `shouldFailSyncProcess` continues to keep `failed` fatal in scheduled runs. Manual sync behavior remains strict.

## Limitations

Provider auth/quota/availability problems remain visible as provider degradation and may yield a partial result; only orchestration failures are explicitly fatal regardless of partial success.
