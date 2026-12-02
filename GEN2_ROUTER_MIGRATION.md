# FreeBench Gen 2 Auto Router — Drop-In Upgrade Guide

## Included Files
Extract this archive directly into the root of `jd-chiles/freebench-v3`:

- `lib/router/prompt-analyzer.ts` — Zero-latency (<1ms) prompt, complexity, capability, and token-budget classifier
- `lib/router/reliability.ts` — Hard dead-model quarantine (<1% / <15% 7-day uptime pruning), rolling-window success-rate circuit breaker, exponential backoff, per-model vs. account-wide 429 isolation, and 4xx capability learning
- `lib/router/cascade.ts` — Multi-factor real-time scoring (quality, reliability, speed, quota headroom, context fit), provider- and family-diverse cascade interleaving, and rebuilt strategies (`speed-quota-saver`, `diverse-failover`, `frontier-escalation`, `hedged-fast`, `verify-cascade`)
- `lib/router/index.ts` — Barrel exports
- `lib/proxy/cooldown.ts` — Backwards-compatible Gen 2 bridge (`CooldownTracker`, `buildProxyRouteChain`, `buildGen2CascadePlan`, `VIRTUAL_MODEL_TASKS`)
- `lib/proxy/server.ts` — Gen 2 proxy execution engine (dynamic prompt routing, per-hop deadlines, staggered hedged racing, 2-stage verify-cascade, rich `X-FreeBench-*` headers, enhanced `/health`)
- `lib/api/router.ts` — Gen 2 hosted router (`filterApiModels`, `selectBestRoute`, `selectDynamicRoute`)
- `app/api/v1/route/route.ts` — Upgraded `GET /api/v1/route` + new prompt-aware `POST /api/v1/route`
- `tests/router-v2.test.ts` — Vitest unit test suite

## New Virtual Model Aliases & Headers
- `freebench/auto` — Adaptive dynamic routing based on live prompt analysis
- `freebench/fast` — Staggered dual-provider hedged race (`hedgeDelayMs = 2500`)
- `freebench/verified` — 2-stage cross-family drafter -> frontier verifier cascade (non-streaming)
- `freebench/quota-saver` — Prioritizes fast, high-RPD endpoints to preserve scarce frontier quotas
- Optional header override: `X-FreeBench-Strategy: adaptive | speed-quota-saver | diverse-failover | frontier-escalation | hedged-fast | verify-cascade`

## Verification
```bash
npm run typecheck
npx vitest run tests/router-v2.test.ts
```
