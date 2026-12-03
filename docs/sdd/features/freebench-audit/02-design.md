# Design

GitHub Actions runs sync and FB-Eval. Supabase holds the eval history and published scores. Vercel serves the leaderboard. Use deterministic router and ingestion fixtures to isolate causes. Validate migration 0006 in local Postgres before deployment and test concurrent and incomplete evaluations. Local SDD and staging add no hosted capacity. Confirm egress and compute headroom before changing hosted workloads.
