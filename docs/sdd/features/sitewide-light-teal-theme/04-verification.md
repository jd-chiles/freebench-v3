# Verification plan: Site-wide light teal research dashboard theme

Status: Verification in progress; final screenshot comparison blocked

## Verification matrix

- `REQ-001`: routes `/`, `/models`, `/models/gemini-2.5-pro`, `/providers`, `/benchmarks`, `/research`, `/guides`, and `/proxy` were visually inspected before the final semantic text-token adjustment. Final color rendering remains unverified because the final browser capture timed out.
- `REQ-002`: before the final adjustment, inspected comparison and provider/model surfaces and tested search/reset, compare navigation, and model-list width at 375px. A final responsive browser check after the token adjustment is blocked.
- `REQ-003`: `npm test` passed 250 tests in 38 files; `npm run lint`, `npm run typecheck`, and `npm run build` passed after the final token adjustment. The prior browser route and interaction review passed before that adjustment.
- Design QA: [design-qa.md](../../../../design-qa.md) records the browser timeout and missing final screenshot artifact. Final result is blocked.
Map every requirement to a behavioral check, including relevant boundary and failure
cases. State exact commands when they are known.
