# Release record: FreeBench reliability and discovery sprints

Status: Ready

## Observable change

Local FreeBench router, Hermes setup guidance and scheduled provider sync behavior now implement the accepted requirements. SEO and SemVer sprints verified existing sound patterns and recorded evidence instead of adding speculative changes.

## Requirement and evidence summary

All REQ-001 through REQ-007 have focused regression or static verification recorded in `.sdd/evidence/reliability-and-discovery-sprints.jsonl`.

## Compatibility, configuration, security, and migration notes

The proxy defaults to at least six upstream calls, scaling with configured providers up to 32, while planning up to 40 candidates and enforcing a two-minute total request deadline. `--max-failovers` may override the call budget from 1 through 32. Hourly provider sync runs fail visibly after incomplete results are persisted. No secrets were added to source or logs.

## Limitations

The local dry-run used the bundled seed snapshot after its remote catalog request was unavailable; it showed 13 configured providers and a 13-call default budget. Production catalog refresh and live inference after this code change remain unverified. The Kilo offering gap and Search Console coverage require follow-up measurement. No commit, push or deployment occurred.
