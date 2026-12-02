import { describe, expect, it } from 'vitest';
import { generateMetadata, generateStaticParams } from '@/app/guides/[guide]/page';
import { metadata } from '@/app/guides/page';
import legacyOpenCodePage from '@/app/guides/opencode-zen/page';
import { getSiteUrl } from '@/lib/site';

describe('coding setup guides', () => {
  it('publishes exactly the three maintained guide paths', () => {
    expect(generateStaticParams()).toEqual([
      { guide: 'opencode' },
      { guide: 'hermes' },
      { guide: 'kilo' },
    ]);
  });

  it('declares a canonical matching each indexable guide and its share URL', async () => {
    const origin = getSiteUrl();
    expect(metadata.alternates?.canonical).toBe(`${origin}/guides`);
    expect(metadata.openGraph?.url).toBe(`${origin}/guides`);

    for (const params of generateStaticParams()) {
      const guideMetadata = await generateMetadata({ params: Promise.resolve(params) });
      const url = `${origin}/guides/${params.guide}`;
      expect(guideMetadata.alternates?.canonical).toBe(url);
      expect(guideMetadata.openGraph?.url).toBe(url);
    }
  });

  it('permanently redirects the historical OpenCode Zen guide to its new canonical URL', () => {
    expect(legacyOpenCodePage).toThrowError(
      expect.objectContaining({ digest: 'NEXT_REDIRECT;replace;/guides/opencode;308;' }),
    );
  });

  it('returns a 404 for unknown and prototype-property guide names', async () => {
    for (const guide of ['missing', 'constructor', '__proto__']) {
      await expect(generateMetadata({ params: Promise.resolve({ guide }) }))
        .rejects.toThrowError(expect.objectContaining({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }));
    }
  });
});
