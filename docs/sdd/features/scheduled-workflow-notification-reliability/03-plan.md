# Plan: Scheduled workflow notification reliability

Status: Draft

- [x] `TASK-001`: Add tested eval outcome helper and opt-in `--allow-empty` CLI handling. [`REQ-002`, `REQ-003`, `REQ-004`]
- [x] `TASK-002`: Pass `--allow-empty` only from scheduled eval and sweep runs. [`REQ-002`, `REQ-003`]
- [x] `TASK-003`: Make sync and benchmark scheduled runs non-strict for partial outcomes while keeping manual dispatch strict. [`REQ-001`, `REQ-003`]
- [x] `TASK-004`: Run focused tests, typecheck, lint, workflow validation and diff checks. [`REQ-004`]
- [x] `TASK-005`: Review actual failure evidence and verify no notification settings, secrets or production data were changed. [`REQ-003`, `REQ-004`]
