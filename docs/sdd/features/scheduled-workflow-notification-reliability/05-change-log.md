# Change log: Scheduled workflow notification reliability

## 2026-12-20

- Diagnosed recurring scheduled Actions failures from authenticated GitHub run/job logs.
- Confirmed repeated failures were caused by strict partial-sync handling and all-aborted eval batches caused by upstream provider HTTP failures.
- Changed scheduled sync/benchmark commands to preserve partial run details without exiting nonzero; manual dispatch remains strict.
- Added schedule-only `--allow-empty` for eval and provider sweep batches; aborted attempts and summary output remain recorded.
- Kept real setup, persistence, failed-sync and unexpected script errors fatal.
