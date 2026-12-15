# Design: Workflow reliability

Use nullable aggregate scores from migration 0006 as incomplete evidence. Rank each eligible provider/model pair by latest outcome within 24 hours before trimming scheduled batches. Retain retries when all options recently failed. Prefer distinct providers at equal health. Keep manual modes unchanged. Use npm trusted publishing with scoped identity permission. No schema changes, credential edits or hosted writes.
Upgrade direct parser, validator and test runner dependencies and target the nested PostCSS version. Avoid framework migration when a compatible transitive fix exists.
