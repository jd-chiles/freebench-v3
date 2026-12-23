# Correct free inference tier classifications

Status: Complete

## Authorized outcome

Make the FreeBench catalog and router distinguish recurring no-cost API access, finite trial keys, and paid-only API access so users are not routed to endpoints that cannot serve free inference.

## In scope

- Correct Mistral's Free mode classification and prevent it from being polled as a free API.
- Classify Cohere trial API access as finite trial access.
- Ensure free-only router selection continues to admit only recurring free offers.
- Migrate historical Mistral listings out of available free offerings.
- Add focused regression coverage and evidence.

## Out of scope

- Applying the database migration to production, publishing, or changing provider accounts.
- Guaranteeing provider uptime or quotas.

## Constraints and existing evidence

- Mistral's official API docs state Free mode has no API usage and chat requests return HTTP 402: https://docs.mistral.ai/admin/billing-usage/usage-limits
- Cohere's official docs distinguish free limited trial API keys from production keys: https://docs.cohere.com/docs/cohere-faqs
- Existing `provider_availability.tier_type` supports only `always_free` and `trial_credit`.
- Google's project/model/account-specific limits are now represented as unknown in config, with stale DB limits ignored by the resolver.
