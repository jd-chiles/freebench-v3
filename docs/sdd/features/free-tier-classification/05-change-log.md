# Change log: Correct free inference tier classifications

- Expanded the persisted and API tier classification to include `paid_only`.
- Corrected Mistral and Cohere access labels and removed Mistral from free catalog polling.
- Added migration to retire historic Mistral listings and reclassify Cohere rows.
- Preserved Google unknown quotas despite stale persisted values.
