import { expect, it, vi } from 'vitest';
import { POST as health } from '@/app/api/v1/report-health/route';
import { POST as rate } from '@/app/api/v1/report-429/route';
import { POST as subscribe } from '@/app/api/newsletter/route';
import { insert, lookup, reportingClient } from './reporting-client';

const client = vi.fn(() => reportingClient as typeof reportingClient | null);
vi.mock('@/lib/supabase/client', () => ({ getSupabaseAnonClient: () => client() }));
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => client() }));

function request(body: unknown, ip = '192.0.2.1') {
  return new Request('https://example.org', {
    method: 'POST', headers: { 'x-real-ip': ip }, body: JSON.stringify(body),
  });
}

const item = { provider_slug: 'groq', provider_model_id: 'example', ok: true };

it('does not count failed batches or block their retry', async () => {
  const batch = { reports: [item, item] };
  insert.mockResolvedValueOnce({ error: { message: 'denied' } });
  const response = await health(request(batch));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ accepted: 0 });
  expect(await (await health(request(batch))).json()).toEqual({ ok: true, accepted: 1, deduplicated: 1 });
});

it('allows retry after missing storage, failed lookup and thrown insert', async () => {
  client.mockReturnValueOnce(null);
  expect((await rate(request(item))).status).toBe(503);
  lookup.mockResolvedValueOnce({ error: {} });
  expect((await rate(request(item))).status).toBe(503);
  insert.mockRejectedValueOnce(new Error('offline'));
  expect((await rate(request(item))).status).toBe(503);
  expect(await (await rate(request(item))).json()).toEqual({ ok: true });
});

it('does not acknowledge concurrent reports while a write is pending', async () => {
  const body = { ...item, provider_model_id: 'busy' };
  const first = rate(request(body));
  const second = rate(request(body));
  expect((await Promise.all([first, second])).map(r => r.status).sort()).toEqual([200, 409]);
});

it('distinguishes demo, denial, duplicate, live and throttled signups', async () => {
  const signup = (ip: string) => subscribe(request({ email: 'User@example.org' }, ip));
  client.mockReturnValueOnce(null);
  expect((await signup('a')).status).toBe(503);
  insert.mockResolvedValueOnce({ error: { code: '42501' } });
  expect((await signup('b')).status).toBe(503);
  insert.mockResolvedValueOnce({ error: { code: '23505' } });
  const duplicate = await signup('c');
  expect(await duplicate.json()).toEqual({ ok: true, mode: 'live' });
  expect(await (await signup('d')).json()).toEqual({ ok: true, mode: 'live' });
  expect((await signup('d')).status).toBe(429);
});

it('allows an immediate newsletter retry after storage recovers', async () => {
  const ip = 'retry-after-storage-recovery';
  client.mockReturnValueOnce(null);
  expect((await subscribe(request({ email: 'retry@example.org' }, ip))).status).toBe(503);

  insert.mockResolvedValueOnce({ error: null });
  const retry = await subscribe(request({ email: 'retry@example.org' }, ip));
  expect(retry.status).toBe(200);
  expect(await retry.json()).toEqual({ ok: true, mode: 'live' });
});

