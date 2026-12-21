# Scheduled sync orchestration failure guard

Status: Draft

## Authorized outcome

Close PR review finding #2 by keeping scheduled sync runs tolerant of routine provider-only partial results while guaranteeing orchestration errors (especially failed ISR/cache revalidation) persist as failed and exit nonzero.

## In scope

- Separate provider-data errors from orchestration errors when classifying final sync status.
- Add focused tests for provider-only partial outcomes and orchestration failures after partial success.
- Update SDD release evidence and resolve the review finding in the PR branch.

## Out of scope

- Changing provider credentials, billing plans, probes, alerting, or score materialization.
- Treating external provider auth/quota issues as orchestration errors.
- Deploying or merging this PR before CI/review completion.

## Constraints and existing evidence

Current scheduled workflow commands omit `--fail-on-partial` and manual dispatch retains it. `scripts/sync.ts` catches ISR revalidation exceptions, logs them with `source: 'orchestrator'`, and currently classifies any partial-success run as `partial`. The caller should persist those errors as `failed`; the existing process exit helper already keeps `failed` fatal.
