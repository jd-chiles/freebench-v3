import { afterEach, describe, expect, it, vi } from 'vitest';
import { pollCloudflare } from '@/lib/providers/cloudflare';
import { pollCohere } from '@/lib/providers/cohere';
import { pollGoogle } from '@/lib/providers/google';
import { shouldApplyDeactivation } from '@/lib/providers/http';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Catalog retirement evidence', () => {
  it('keeps observed Google offers without treating a repeated cursor as a full inventory', async () => {
    vi.stubEnv('GOOGLE_AI_API_KEY', 'fixture-key');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }],
      nextPageToken: 'repeated',
    })));

    const result = await pollGoogle();

    expect(result.ok).toBe(true);
    expect(result.models).toHaveLength(1);
    expect(shouldApplyDeactivation(result)).toBe(false);
  });

  it('treats a nonempty Cloudflare HTML fallback as partial', async () => {
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', undefined);
    vi.stubEnv('CLOUDFLARE_API_TOKEN', undefined);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      '<div data-models-cell data-model-id="@cf/example/chat" data-model-task="Text Generation" data-facet-providers="cloudflare-hosted">',
    )));

    const result = await pollCloudflare();

    expect(result.models).toHaveLength(1);
    expect(shouldApplyDeactivation(result)).toBe(false);
  });

  it('does not trust a truncated authenticated Cloudflare inventory for retirement', async () => {
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'fixture-account');
    vi.stubEnv('CLOUDFLARE_API_TOKEN', 'fixture-key');
    const fetchMock = vi.fn(async (input: string) => {
      const page = new URL(input).searchParams.get('page');
      return Response.json({
        success: true,
        result: [{ name: `@cf/example/chat-${page}` }],
        result_info: { page: Number(page), per_page: 100, total_count: 2_100 },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await pollCloudflare();

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(20);
    expect(shouldApplyDeactivation(result)).toBe(false);
  });

  it('follows Cohere continuation tokens before trusting missing entries', async () => {
    vi.stubEnv('COHERE_API_KEY', 'fixture-key');
    const fetchMock = vi.fn(async (input: string) => new URL(input).searchParams.has('page_token')
      ? Response.json({ models: [{ name: 'command-r-plus' }] })
      : Response.json({ models: [{ name: 'command-r' }], next_page_token: 'second-page' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await pollCohere();

    expect(result.models.map((model) => model.provider_model_id)).toEqual(['command-r', 'command-r-plus']);
    expect(shouldApplyDeactivation(result)).toBe(true);
  });
});
