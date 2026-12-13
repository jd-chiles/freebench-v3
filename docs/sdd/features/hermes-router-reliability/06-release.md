# Hermes proxy reliability

Status: Ready

Local only. REQ-001 enforces the configured provider list. REQ-002 checks tool-enabled upstream responses before committing. REQ-003 has both simulated-provider and live-provider Hermes evidence.

Run the self-contained provider simulation from the repository root with a trusted Hermes checkout and its existing venv.

    node --import tsx scripts/hermes-smoke.ts <hermes-agent-checkout>

The simulation requires a working Hermes file tool, including Git Bash on Windows. It uses a temporary profile and placeholder keys. It verifies the returned file content and final answer.

Live test result on 2026-12-12: Hermes completed the real file-read tool round trip with the whole pool of 13 auto-detected providers. One synthetic HTTP 429 was injected to verify rate-limit recovery. Across two Hermes requests, nine live provider requests were made, with a 512 output-token ceiling per attempt. The router reached a successful Groq route, recovered from another Groq HTTP 400 through Cloudflare, and Hermes returned the fixture contents. Pollinations' route was rate-limited. Google and SambaNova returned 404 or 402 responses, Kilo returned 404, and SiliconFlow returned 402 during the test. These failures point to catalog or account compatibility gaps for this environment. The test is bounded by request count and output tokens. It did not inspect provider billing dashboards, so an exact dollar charge is unverified.

For a live setup see app/guides/content.ts. Restrict providers explicitly. Only include providers trusted with prompts, tool schemas and file contents. The offline flag controls catalog refresh only. Live chat still forwards requests to those providers.

The proxy checks a leading tool call through its finish event or DONE marker. It passes text through once substantive content starts. An error after that point cannot safely trigger a retry. Tool schema validation and execution stay with the client. The initial stream buffer is limited to 256 KiB or 4096 chunks while waiting for a usable event. The attempt timeout includes validation.
