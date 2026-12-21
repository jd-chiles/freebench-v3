# Change log: Benchmark source expansion sprint 4

- Added a bounded BFCL V4 CSV adapter and 26 category mappings.
- Added an opt-in `--source bfcl` CLI path; preserved LiveBench as the default.
- Added collision-aware alias matching so FC and prompt results are not silently merged.
- Added a committed source JSON export and a separate research table/download route.
- Documented BFCL freshness and excluded its source aggregate, rank, cost, and latency from FreeBench category evidence.
- Added parser and evidence view tests.
