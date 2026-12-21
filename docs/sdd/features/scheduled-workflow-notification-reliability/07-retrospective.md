# Retrospective: Scheduled workflow notification reliability

A scheduled integration job should reserve failed status for the job’s own inability to run or persist results. Provider-specific throttles and inaccessible paid tiers are benchmark outcomes that should be preserved as partial/aborted evidence and surfaced in a summary, rather than repeated GitHub CI failure alerts.
