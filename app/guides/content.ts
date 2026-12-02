type GuideLink = { readonly label: string; readonly href: string };

type Guide = {
  readonly slug: string;
  readonly agent: string;
  readonly title: string;
  readonly summary: string;
  readonly access: string;
  readonly reviewed: string;
  readonly steps: readonly { readonly title: string; readonly detail: string; readonly command?: string }[];
  readonly verification: string;
  readonly fallback: string;
  readonly sources: readonly GuideLink[];
  readonly related: readonly GuideLink[];
};

export const GUIDES: readonly Guide[] = [
  {
    slug: 'opencode',
    agent: 'OpenCode',
    title: 'How to Use Free Models in OpenCode v2',
    summary: 'Set up a free Console model in OpenCode v2 or connect OpenRouter. Confirm the exact model ID, price and permissions before your first coding task.',
    access: 'OpenCode Console free chat models run inside OpenCode. An OpenRouter API key gives you a separate route with its own model catalog and limits.',
    reviewed: '2026-12-01',
    steps: [
      {
        title: 'Install OpenCode v2',
        detail: 'Choose the installation method for your OS in the official guide. The command below is the npm option. On Windows, OpenCode documents a standalone binary. If you already use v1, read the migration guide before switching.',
        command: 'npm install -g @opencode/cli\nopencode --version',
      },
      {
        title: 'Connect Console and choose a free model',
        detail: 'In a scratch directory, launch OpenCode. In the terminal UI, select OpenCode from /connect if needed. Use /models and choose a Console entry that currently shows zero input and output prices. Check workspace billing and any paid fallback before you send a request. Some free entries have model-specific retention or training terms.',
        command: 'opencode\n/connect\n/models',
      },
      {
        title: 'Use OpenRouter if you want a provider API route',
        detail: 'Select OpenRouter from /connect and supply its API key. Pick a currently listed :free variant in /models. OpenCode uses a provider prefix, so a catalog ID of author/model:free is selected in the CLI as openrouter/author/model:free. Substitute the exact ID shown by your account.',
        command: 'opencode run --model "openrouter/author/model:free" "Reply with OK without using tools."',
      },
    ],
    verification: 'Check the provider and model in /models before each new session. A short text response in a scratch directory confirms the route answered. To check an agent workflow, use the same model on a disposable repository and ask it to read one file in Plan mode. Inspect the tool call and result before using the route for edits.',
    fallback: 'If the Console listing disappears, pick another currently free Console model or switch to an OpenRouter free variant. If the provider returns 429, wait for its reset or switch to an eligible provider with a separate quota.',
    sources: [
      { label: 'OpenCode installation', href: 'https://opencode.ai/docs/' },
      { label: 'OpenCode v1 migration guide', href: 'https://opencode.ai/docs/migrate-v1/' },
      { label: 'Console pricing and model-level privacy', href: 'https://opencode.ai/docs/console/models/' },
      { label: 'OpenCode provider and model selection', href: 'https://opencode.ai/docs/providers/#gateways' },
      { label: 'OpenCode agents and Plan mode', href: 'https://opencode.ai/docs/agents/' },
    ],
    related: [
      { label: 'OpenCode free-tier listings', href: '/providers/opencode' },
      { label: 'OpenRouter model access and limits', href: '/providers/openrouter' },
      { label: 'Compare models for coding', href: '/best/coding' },
    ],
  },
  {
    slug: 'hermes',
    agent: 'Hermes Agent',
    title: 'How to Use Free Models in Hermes Agent',
    summary: 'Connect Hermes Agent to an OpenRouter free model, run a one-shot check and verify which model handles tools and background requests.',
    access: 'Use an OpenRouter key and an eligible :free model in Hermes Agent. Choose a named model if you want to reproduce a run. The OpenRouter free router can select a different model on later requests.',
    reviewed: '2026-12-01',
    steps: [
      {
        title: 'Install Hermes and connect OpenRouter',
        detail: 'Follow the Nous Research installation guide for your platform. From your terminal, open the provider wizard and select OpenRouter. Enter your API key in the wizard or follow its connection flow. Keep the key out of your repository.',
        command: 'hermes model',
      },
      {
        title: 'Select an exact free model',
        detail: 'Look up a current :free ID in OpenRouter’s catalog and select it as the default. Free variants have per-minute and account-level daily limits. Your key’s usage endpoint reports the daily allowance and remaining requests for the current UTC day. For workloads that use tools, check the named model and upstream endpoint for tool support and context. Check configured fallback and auxiliary models for their own prices.',
      },
      {
        title: 'Run a one-shot chat request',
        detail: 'In a scratch directory, replace author/model:free with the OpenRouter model ID. The provider and model arguments make the test independent of your default model selection.',
        command: 'hermes chat --oneshot --provider openrouter --model "author/model:free" -q "Reply with OK without using tools."',
      },
    ],
    verification: 'Check the request in your OpenRouter activity and confirm the model and billed amount. To check tool use, ask Hermes to read a public test file in a disposable directory and confirm the output against the file. Review the upstream data policy before providing private code, memory or file contents.',
    fallback: 'If a model rejects tools, select a free endpoint that advertises tool calling and run the file-read check again. A different free model may help when a single upstream is saturated. For an exhausted OpenRouter account quota, wait for the reset or use a verified route from a separate provider.',
    sources: [
      { label: 'Hermes Agent installation', href: 'https://hermes-agent.nousresearch.com/docs/getting-started/installation' },
      { label: 'Hermes provider setup', href: 'https://hermes-agent.nousresearch.com/docs/integrations/providers' },
      { label: 'Hermes CLI and one-shot usage', href: 'https://hermes-agent.nousresearch.com/docs/reference/cli-commands' },
      { label: 'Hermes auxiliary model settings', href: 'https://hermes-agent.nousresearch.com/docs/user-guide/configuration' },
      { label: 'OpenRouter free model catalog', href: 'https://openrouter.ai/collections/free-models/' },
      { label: 'OpenRouter free model router', href: 'https://openrouter.ai/openrouter/free' },
      { label: 'OpenRouter limits', href: 'https://openrouter.ai/docs/api_reference/limits' },
      { label: 'OpenRouter upstream logging and retention policies', href: 'https://openrouter.ai/docs/guides/privacy/provider-logging' },
    ],
    related: [
      { label: 'OpenRouter model access and limits', href: '/providers/openrouter' },
      { label: 'Compare free models for tool calling', href: '/best/tool-calling' },
    ],
  },
  {
    slug: 'kilo',
    agent: 'Kilo Code',
    title: 'How to Use Free Models in Kilo Code',
    summary: 'Set up Kilo Code CLI or the VS Code extension with a free Kilo Gateway model. Check rate limits, routed model identity and background costs.',
    access: 'Choose a named free Kilo Gateway model for a repeatable setup. Auto Free selects a model per session, so record the resolved model when comparing results.',
    reviewed: '2026-12-01',
    steps: [
      {
        title: 'Install Kilo Code',
        detail: 'Use the official Kilo CLI instructions for your platform and confirm the installed version. In VS Code, open the Kilo Code extension and follow its sign-in instructions.',
        command: 'kilo --version\nkilo',
      },
      {
        title: 'Select a free Kilo Gateway model',
        detail: 'In the CLI, open /connect if you need to sign in. Open /models and search for free. In VS Code, search from the model picker below chat. Check the selected model ID against the Gateway catalog. Kilo cites an hourly limit of 200 free requests per IP across authenticated and anonymous Gateway requests. An upstream provider can also apply its own limits.',
        command: '/models',
      },
      {
        title: 'Check background work and send a test prompt',
        detail: 'Use Ask mode in a scratch project and send the test prompt below. Check the model and usage afterward. Editor autocomplete and tasks such as session summaries can use separate settings. Verify those settings before longer coding sessions.',
        command: 'Reply with OK without using tools.',
      },
    ],
    verification: 'Verify the exact model, price and charged amount in the Gateway usage view where available. For a tool-use check, ask Kilo to read one file in the scratch project and compare the returned text. Kilo documents that Auto Free can route to providers that log requests, so check the serving model’s terms before sharing project code.',
    fallback: 'If a single model is saturated, try another named free model that fits the task. If the Gateway’s shared hourly allowance is exhausted, wait for the reset or switch to a different provider in Kilo’s provider settings and confirm that route’s price separately.',
    sources: [
      { label: 'Kilo Code CLI installation and commands', href: 'https://kilo.ai/docs/code-with-ai/platforms/cli' },
      { label: 'Kilo authentication and provider selection', href: 'https://kilo.ai/docs/getting-started/setup-authentication' },
      { label: 'Using Kilo for free', href: 'https://kilo.ai/docs/getting-started/using-kilo-for-free' },
      { label: 'Kilo Gateway free models and Auto Free data handling', href: 'https://kilo.ai/docs/gateway/models-and-providers' },
      { label: 'Kilo Gateway limits and billing', href: 'https://kilo.ai/docs/gateway/usage-and-billing' },
    ],
    related: [
      { label: 'Kilo Gateway model access and limits', href: '/providers/kilo' },
      { label: 'Compare models for agentic coding', href: '/best/agentic-coding' },
    ],
  },
];

export function guideHref(guide: Guide): string {
  return `/guides/${guide.slug}`;
}
