import Link from 'next/link';

const reviewedOn = '2026-12-01';
const sourceLink = 'text-emerald-300 underline decoration-zinc-500 underline-offset-2 hover:decoration-emerald-300';

function ReviewDate() {
  return <p className="text-xs text-zinc-400">Provider documentation reviewed <time dateTime={reviewedOn}>December 1, 2026</time>.</p>;
}

function ChatRequest({ url, keyName, model }: {
  readonly url: string;
  readonly keyName: string;
  readonly model: string;
}) {
  const payload = JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with OK.' }] });
  const command = [
    `curl --fail-with-body '${url}/chat/completions'`,
    `  -H "Authorization: Bearer $${keyName}"`,
    `  -H 'Content-Type: application/json'`,
    `  --data '${payload}'`,
  ].join(' \\\n');

  return (
    <>
      <p>Set <code>{keyName}</code> in your shell, then send a test request.</p>
      <pre className="overflow-x-auto rounded-md border border-zinc-800 bg-zinc-950 p-3 text-xs leading-5"><code>{command}</code></pre>
    </>
  );
}

export function OpenRouterNotes() {
  return (
    <section aria-labelledby="access-and-limits" className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm leading-6 text-zinc-300">
      <h2 id="access-and-limits" className="text-base font-semibold text-zinc-100">OpenRouter free model access and rate limits</h2>
      <p>
        Use an OpenRouter API key with the exact model ID ending in <code>:free</code> for free inference without a credit
        purchase. Standard limits are 20 requests per minute and 50 per UTC day. OpenRouter advertises 1,000 daily requests
        after $10 in lifetime credit purchases and documents a $9 activation threshold to account for top-up fees.
        Failed attempts count toward the daily limit. Other $0 listings may require a funded account.
      </p>
      <p>
        Pin an exact model ID to compare coding results. The <code>openrouter/free</code> router picks an eligible free model
        for each request, so the model can vary. Start with the <Link href="/best/coding" className={sourceLink}>coding ranking</Link>{' '}
        and check whether the exact listing below supports the features your client needs.
      </p>
      <ChatRequest url="https://openrouter.ai/api/v1" keyName="OPENROUTER_API_KEY" model="openrouter/free" />
      <p>
        After a 429, follow <code>Retry-After</code> if present and check <code>GET /api/v1/key</code> for the remaining daily
        free-request quota. A 429 can also come from an upstream provider at capacity. If your allowance is exhausted,
        wait for the reset or configure <Link href="/proxy" className={sourceLink}>fallback to another free provider</Link>.
      </p>
      <p>
        Data handling depends on the upstream provider and routing settings. Review provider policies for logging, retention and
        training before sending sensitive prompts. Filtering by data policy can reduce the pool of eligible free endpoints.
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="OpenRouter documentation">
        <li><a href="https://openrouter.ai/collections/free-models/" className={sourceLink}>Free model catalog</a></li>
        <li><a href="https://openrouter.ai/docs/api_reference/limits" className={sourceLink}>Rate limits and 429 errors</a></li>
        <li><a href="https://openrouter.ai/docs/guides/routing/routers/free-router" className={sourceLink}>Free Models Router</a></li>
        <li><a href="https://openrouter.ai/docs/guides/privacy/provider-logging" className={sourceLink}>Upstream data policies</a></li>
      </ul>
      <ReviewDate />
    </section>
  );
}

export function GroqNotes() {
  return (
    <section aria-labelledby="access-and-limits" className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm leading-6 text-zinc-300">
      <h2 id="access-and-limits" className="text-base font-semibold text-zinc-100">Groq Free Plan requests and token limits</h2>
      <p>
        Use a Groq API key with the OpenAI-compatible base URL <code className="break-all">https://api.groq.com/openai/v1</code>.
        Free limits vary by model and apply across your organization. At review time, Groq lists <code>openai/gpt-oss-120b</code>{' '}
        and <code>openai/gpt-oss-20b</code> at 30 requests per minute, 1,000 per day, 8,000 tokens per minute and 200,000 per day
        on the Free Plan. Check your organization&apos;s limits for the exact allowance.
      </p>
      <ChatRequest url="https://api.groq.com/openai/v1" keyName="GROQ_API_KEY" model="openai/gpt-oss-20b" />
      <p>
        Long prompts can hit the token cap before the request cap. On a 429, read <code>Retry-After</code> and the remaining
        request and token headers. Groq&apos;s request headers refer to the daily limit, and its token headers refer to the
        per-minute limit. If the window is too long to wait, <Link href="/providers" className={sourceLink}>compare recurring free APIs</Link>.
      </p>
      <p>
        Groq documents possible temporary inference logging for reliability or abuse monitoring. Organization administrators can
        enable Zero Data Retention in Data Controls, which also disables features that need to retain data.
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Groq documentation">
        <li><a href="https://console.groq.com/docs/rate-limits" className={sourceLink}>Model-specific rate limits</a></li>
        <li><a href="https://console.groq.com/settings/limits" className={sourceLink}>Organization limits</a></li>
        <li><a href="https://console.groq.com/docs/openai" className={sourceLink}>OpenAI SDK compatibility</a></li>
        <li><a href="https://console.groq.com/docs/your-data" className={sourceLink}>Data controls and retention</a></li>
      </ul>
      <ReviewDate />
    </section>
  );
}

export function KiloNotes() {
  return (
    <section aria-labelledby="access-and-limits" className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm leading-6 text-zinc-300">
      <h2 id="access-and-limits" className="text-base font-semibold text-zinc-100">Kilo Gateway free access and rate limits</h2>
      <p>
        Eligible <code>:free</code> model IDs support anonymous requests at the OpenAI-compatible base URL{' '}
        <code className="break-all">https://ai-gateway.kilo.ai/api/v1</code>. Kilo documents a shared IP cap of 200 free requests
        per hour for both anonymous and authenticated requests. Individual upstream providers can also apply rate limits.
      </p>
      <p>
        The <code>kilo-auto/free</code> option rotates among free models. Kilo says it may route to providers that log prompts
        and outputs and use them to improve their services. Check the terms for the model handling your data.
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Kilo documentation">
        <li><a href="https://kilo.ai/docs/gateway/authentication" className={sourceLink}>Gateway authentication</a></li>
        <li><a href="https://kilo.ai/docs/gateway/usage-and-billing" className={sourceLink}>Free request limits</a></li>
        <li><a href="https://kilo.ai/docs/getting-started/using-kilo-for-free" className={sourceLink}>Auto Free data handling</a></li>
      </ul>
      <ReviewDate />
    </section>
  );
}

export function OpenCodeNotes() {
  return (
    <section aria-labelledby="access-and-limits" className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm leading-6 text-zinc-300">
      <h2 id="access-and-limits" className="text-base font-semibold text-zinc-100">OpenCode Console free chat models</h2>
      <p>
        OpenCode Console, formerly Zen, requires the OpenCode client for its free chat models. Use the{' '}
        <Link href="/guides/opencode" className={sourceLink}>OpenCode setup guide</Link> to choose a free model in the catalog.
        Free listings can be temporary. Check the current model terms for access and any applicable quota.
      </p>
      <p>
        Data handling varies by model. Some free offers permit the provider to retain input and output or use customer
        data to improve the model. Read the vendor&apos;s model-specific privacy terms before sending sensitive data.
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="OpenCode documentation">
        <li><a href="https://opencode.ai/docs/console/models/#endpoints" className={sourceLink}>Free chat access requirements</a></li>
        <li><a href="https://opencode.ai/docs/console/models/#free-models" className={sourceLink}>Current free models</a></li>
        <li><a href="https://opencode.ai/docs/console/models/#privacy" className={sourceLink}>Model privacy terms</a></li>
      </ul>
      <ReviewDate />
    </section>
  );
}
