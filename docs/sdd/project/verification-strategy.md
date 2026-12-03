# Verification strategy

Run focused Vitest cases for the changed behavior, followed by `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` for a release. Run typecheck and the web build sequentially because Next regenerates its type files during the build. For CLI or proxy changes, also run `npm run build:cli` and exercise an offline route.

For eval changes, run the fixed reference suites for the affected seeds. For migrations, apply the sequence to disposable local Postgres and verify data invariants and role behavior using fixtures. For web changes, run `node scripts/smoke-audit.mjs` against the built app with seed data and no hosted database credentials. For workflow changes, validate YAML, embedded shell syntax, and success and failure paths with provider calls stubbed.

Before releasing, confirm Free tier headroom and the intended project ref. Record the migration run, CI for the release SHA, and read-only production checks.
