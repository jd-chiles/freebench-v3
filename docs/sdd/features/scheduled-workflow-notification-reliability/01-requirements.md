# Requirements: Scheduled workflow notification reliability

Status: Draft

- `REQ-001`: Routine partial provider sync results do not fail scheduled GitHub Actions jobs.
  - Acceptance: scheduled sync and benchmark commands omit strict partial-failure mode; actual `failed` status still exits nonzero; manually dispatched runs retain strict handling.
- `REQ-002`: Scheduled FB-Eval batches with no successful provider result are recorded and summarized without creating a failed Actions run.
  - Acceptance: scheduled commands opt into allowing an empty completed-result set; aborted run rows and outcome summary remain; manual runs remain strict.
- `REQ-003`: Real workflow failures remain visible.
  - Acceptance: setup/npm failures, Supabase/persistence exceptions, invalid input, and thrown orchestration errors still fail.
- `REQ-004`: The change is verified and does not hide run outcomes.
  - Acceptance: tests cover scheduled vs strict empty-result handling and sync partial/failed handling; workflow syntax and relevant tests/typecheck/lint pass.
