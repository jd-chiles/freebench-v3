# Project architecture

FreeBench uses Next.js and TypeScript for the public site and API, and Postgres through Supabase for the catalog and benchmark data. Vercel hosts the site. The [infrastructure runbook](../../INFRASTRUCTURE.md) lists production project identities and the workflows that own ingestion and release work.

GitHub Actions reads provider and benchmark sources, records observations, and publishes leaderboard scores. FB-Eval uses a versioned prompt suite and seed. The external Composite uses separate inputs. The public application reads through the anonymous database role. Runtime writers use service credentials on the server or in Actions.

The CLI and proxy use the catalog and configured provider credentials. Evaluate capability requirements and endpoint health before routing. Keep credentials and raw provider errors out of public data. Stage database migrations before deploying scripts that depend on new RPCs.
