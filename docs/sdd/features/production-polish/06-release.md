# Production polish release decision

Status: Pending

- Record candidate SHA, clean CI link, preview URL, staging results and rollback deployment.
- Verify Supabase peak compute and billing-cycle egress against the current Free allocation. Reconcile the project and ledger before any migration. Confirm the trusted publisher for freebench and verify dry-run output separately from live authentication.
- Obtain release authorization for the exact actions. Verify public data, representative routes and revision after promotion. Pause on broken primary journeys, false writes, score corruption or secret exposure. Restore the previous known-good application after approval and verify recovery. Review database compatibility separately.
- Compare 20 scheduled standard runs with the prior 3/20 successes. Target at least 18/20, with no rise in empty batches. Establish baseline empty counts from logs before comparison. Require one weekly sweep with each eligible provider accounted for and no unexplained failures. Record partial and complete counts separately. A skipped provider does not count as a successful evaluation.
- Record residual issues, owners and dates. Do not declare recovery until observed.

## Review branch scope

The review candidate incorporates the prior local reliability, router and discovery work. Production promotion is pending. The packed CLI fell from 815.5 to 260.9 kB after minification and extracting task filtering from the Next.js data layer. Home first-load JS remains 170 kB. The production application and npm package are unchanged by this review.

The fixtures exercise returned errors, thrown exceptions, concurrency, retries, anonymous insert behavior and demo mode. Staging RLS, email delivery, external provider entitlement, npm identity, migration authentication, peak compute and egress require hosted evidence. The historical CLI migration record covers 0005–0007; the current production ledger has not been re-read. Local migration 0008 and review migration 0009 are not confirmed in production. Do not rerun migrations on the strength of the old release text.
