# Release record: Correct free inference tier classifications

Status: Ready

## Observable change

Mistral API inference is labeled paid-only, Cohere trial API keys are labeled trial access, and free-only routing excludes paid API access. Google account-specific quotas remain unknown until verified per account.

## Requirement and evidence summary

REQ-001 through REQ-004 have local regression and build evidence in `.sdd/evidence/free-tier-classification.jsonl`.

## Compatibility, configuration, security, and migration notes

Migration `0009_provider_tier_classification.sql` must be applied before deployment. It preserves historical rows and sets Mistral rows unavailable. No secrets or provider account settings were changed.

## Limitations

The migration has not been applied to production, and hosted provider health was not remeasured. This is local code and migration readiness only.
