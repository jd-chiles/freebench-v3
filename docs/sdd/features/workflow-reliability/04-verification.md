# Verification plan: Workflow reliability

REQ-001 runs npm.cmd test including failed-first, alternate provider and all-failed cases. REQ-002 runs npm.cmd run eval:dry, npm.cmd run build:cli and package smoke checks. REQ-003 reviews the release checklist, npm.cmd run typecheck, npm.cmd run lint, npm.cmd run build and git diff --check.
REQ-004 runs npm.cmd audit and repeats local gates.
