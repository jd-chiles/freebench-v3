# Release record: FreeBench site-wide brand refresh

Status: Ready

Production launch pending; this record covers the verified local UI implementation only.

## Observable change

Replaced the stale dark theme with a coherent light research-atlas visual system, updated the shared navigation to the five primary areas, added a subtle topographic motif, and corrected route surfaces and the model catalog presentation to match the supplied reference.

## Requirement and evidence summary

REQ-001 through REQ-003 are implemented and locally verified. See `04-verification.md` and `.sdd/evidence/freebench-sitewide-brand-refresh.jsonl` for observed checks.

## Compatibility, configuration, security, and migration notes

No data, API, auth, dependency, or migration changes. Existing routes and interactions remain in place. The separate production database workflow remains blocked because the configured Supabase access token cannot link the project.

## Limitations

This record covers the verified local UI change only. The production build passed, but migrations have not run and the new theme is not deployed.
