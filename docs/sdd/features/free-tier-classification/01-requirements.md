# Requirements: Correct free inference tier classifications

Status: Complete

Create stable, testable requirements. Use one identifier per requirement:

- `REQ-001`: Provider classifications reflect whether the documented API access is recurring-free, trial-only, or paid-only.
  - Acceptance: Mistral is paid-only for API, Cohere is trial-credit, and the types/config validate these values.
- `REQ-002`: Paid-only offers cannot appear as available catalog listings or be selected by free-only routing.
  - Acceptance: migration retires historical Mistral availability, provider poller does not discover free offers, and router tests reject paid-only offers.
- `REQ-003`: User-facing provider pages and badges accurately describe paid-only access.
  - Acceptance: Mistral is labeled paid API and trial / recurring labels remain correct.
- `REQ-004`: Google account-specific quota values remain unknown unless verified from the account.
  - Acceptance: stale numeric Google offering values do not leak through limit resolution.
