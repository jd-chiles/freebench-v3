# Plan verification

- REQ-001 — Review all six route sources and the local seed views against the supplied panels. Confirm each section has a real path and a testable outcome.
- REQ-002 — Inspect the visual targets, measurement procedure, responsive matrix and incomplete-data rules. Check the available model IDs and report editions in the bundled data.
- REQ-003 — Verify links, total capacity, sequencing, future test commands and the documentation-only change set. Run `git diff --check` and `python .sdd/bin/agentic_sdd.py check . portfolio-finish-plan --target complete`.

Checks on the existing app establish the starting point only. Future visual acceptance and regression checks belong to the UI implementation.
