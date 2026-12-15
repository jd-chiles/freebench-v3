# Design: Production polish

Keep Next.js, Supabase, current APIs and Actions. Use deterministic fixtures in CI, isolated staging for writes and anonymous reads on production. Resolve returned database errors as well as exceptions. Keep score publication transactional and incomplete aggregates null. Scope state and provider history to the correct offering. Record revision, environment, counts, timestamps and links without secrets or personal data.

Treat external entitlement, billing and identity as dependencies. Preserve existing limits and account controls. No schema or paid tier change is assumed. Use the existing migration ledger before planning any DDL. Use the [verification matrix](04-verification.md) to distinguish code inspection, HTTP responses and executed user journeys.
