# 04-verification

REQ-001 and REQ-002 use npm test -- tests/proxy.test.ts and tests/agent-response.test.ts with mocked upstream failures. REQ-003 uses node --import tsx scripts/hermes-smoke.ts <hermes-agent-checkout> for the isolated tool loop, then adds --live to send bounded requests through the auto-detected free-tier provider pool. The live test injects one 429 and requires the successful completion to come from another provider.
