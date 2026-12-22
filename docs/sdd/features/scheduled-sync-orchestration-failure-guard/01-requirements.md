# Requirements: Scheduled sync orchestration failure guard

Status: Draft

- `REQ-001`: Scheduled sync tolerates provider-only partial results but fails for orchestration errors.
  - Acceptance: A provider error plus at least one successful provider/source yields `partial`; any `source: 'orchestrator'` error yields `failed` regardless of partial provider successes.
- `REQ-002`: Existing sync outcome behavior remains explicit and testable.
  - Acceptance: Tests cover provider partial, orchestration partial, no-success provider failure, and strict vs scheduled process exits.
- `REQ-003`: Update PR evidence and SDD records with the exact verification outcome.
  - Acceptance: Unit tests, typecheck, lint, full repository checks, and SDD completion gate pass; failure semantics are explained in release notes.
