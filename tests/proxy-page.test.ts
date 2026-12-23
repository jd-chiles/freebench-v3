import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LocalProxyPage from '@/app/proxy/page';

const { getLeaderboardData } = vi.hoisted(() => ({ getLeaderboardData: vi.fn() }));

vi.mock('@/lib/data/queries', () => ({ getLeaderboardData }));

describe('proxy page access and failover copy', () => {
  beforeEach(() => {
    getLeaderboardData.mockResolvedValue({ models: [] });
  });

  it('explains pre-response failover and required Pollinations credentials', async () => {
    vi.stubGlobal('React', React);
    try {
      const html = renderToStaticMarkup(await LocalProxyPage());

      expect(html).toContain('Pre-Response Failover');
      expect(html).toContain('before response output begins');
      expect(html).toContain('cannot resume a response on a different model after streaming has started');
      expect(html).toContain('Pollinations requires a key and positive eligible balance');
      expect(html).not.toContain('retries Provider #2 mid-stream');
      expect(html).not.toContain('Pollinations run anonymously with zero signup');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
