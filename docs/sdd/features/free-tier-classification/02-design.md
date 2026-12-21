# Design: Correct free inference tier classifications

Status: Complete

## Current system

Provider static config and persisted offerings share a two-value `tier_type`. Mistral's Free mode is currently described as recurring free despite official docs saying its API is unavailable without paid usage. Cohere is mislabeled recurring. The free router already filters to `always_free`.

## Proposed change

Add `paid_only` to the tier type and SQL constraint. Mark Mistral paid-only, remove its poller from the active free provider inventory, and retire persisted Mistral rows in a forward migration. Mark Cohere `trial_credit`. Keep free-only route predicates strict to `always_free`, and give paid-only providers explicit page and badge treatment. Retain the Google stale-limit guard already in the working tree.

## Interfaces, data, and trust boundaries

Provider data from config and Supabase remains validated at the existing Zod and typed API boundaries. Existing API `tier_type` gains the explicit value `paid_only`. Migration is additive to the constraint and only marks old Mistral rows unavailable.

## Compatibility and migration

The forward migration must be applied before code that writes `paid_only` offerings is deployed. Existing old clients can safely ignore the new label only if they treat unknown labels as non-free; current clients are updated in lockstep. Historical data is preserved, with Mistral availability set false.

## Risks and decisions requiring approval

Production migration and release are not included. No unresolved product choice remains: official docs explicitly state Mistral's API requires paid usage.
