# Local router benchmark

Run `npm run benchmark:router` to replay the task-routing workload against the checked-in `data/seed-snapshot.json`. Pass `-- --iterations=25` for a short CI run or select 1–10,000 iterations for a local sample.

The JSON report includes the SHA-256 of the catalog snapshot, per-workload route-planning p50/p95, task match and successful route counts, selected catalog quality, quality regret within the returned shortlist, planned fallback count, and selected providers. The fixed workloads cover general chat, math, agentic coding, and a provider-constrained request. Invalid or empty selections fail the command.

This is an offline routing benchmark. It does not call a model, judge generated answers, or claim live provider latency or availability. Proxy tests exercise mocked upstream failures, fallback attempts, and request budgets. Compare real inference quality and p95 only in an approved staging run, using the same prompts and model/provider pins for each router version.

CI runs 25 iterations after typecheck, lint, and tests. It verifies routing behavior and emits timing data without a hardware-dependent latency cutoff. Use the catalog SHA and workload names to compare reports from different revisions.
