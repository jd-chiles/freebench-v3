import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordJourney } from '@/lib/analytics/journey';

const storage = new Map<string, string>();
const location = new URL('http://localhost:3000/?q=private-search');
const readSteps = () => JSON.parse(storage.get('freebench:journey:v1') ?? '[]');

beforeEach(() => {
  storage.clear();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('NEXT_PUBLIC_LOCAL_JOURNEYS', '1');
  vi.stubGlobal('window', { location, sessionStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  } });
  vi.stubGlobal('document', { referrer: 'https://chatgpt.com/c/private-conversation' });
  vi.stubGlobal('navigator', {});
  vi.useFakeTimers();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('local journey recording', () => {
  it('orders actions across screens and keeps acquisition without raw URLs', () => {
    recordJourney({ action: 'view' }, '/');
    vi.advanceTimersByTime(2000);
    recordJourney({ action: 'view' }, '/models/private-input');
    const [first, next] = readSteps();
    expect(first).toMatchObject({ step: 1, page: 'leaderboard', source: 'chatgpt' });
    expect(next).toMatchObject({ visit: first.visit, step: 2, elapsedMs: 2000, page: 'model', landing: 'leaderboard' });
    expect(JSON.stringify(readSteps())).not.toContain('private-');
  });
  it('starts a new visit after 30 minutes of inactivity', () => {
    recordJourney({ action: 'view' }, '/stack');
    vi.advanceTimersByTime(30 * 60_000);
    recordJourney({ action: 'view' }, '/compare');
    const [first, next] = readSteps();
    expect(next.visit).not.toBe(first.visit);
    expect(next).toMatchObject({ step: 1, landing: 'compare', elapsedMs: 0 });
  });
  it('retains only the latest 200 steps without restarting their sequence', () => {
    for (let i = 0; i < 205; i++) recordJourney({ action: 'view' }, '/');
    expect(readSteps()).toHaveLength(200);
    expect(readSteps()[0].step).toBe(6);
    expect(readSteps()[199].step).toBe(205);
  });
  it('recovers from invalid storage and tolerates storage denial', () => {
    storage.set('freebench:journey:v1', '{');
    recordJourney({ action: 'view' }, '/not-a-public-route');
    expect(readSteps()[0]).toMatchObject({ page: 'other', step: 1 });
    vi.stubGlobal('window', { location, get sessionStorage() { throw new Error('denied'); } });
    expect(() => recordJourney({ action: 'view' }, '/')).not.toThrow();
  });
  it('stays off without explicit opt-in and in a production build', () => {
    vi.stubEnv('NEXT_PUBLIC_LOCAL_JOURNEYS', '');
    recordJourney({ action: 'view' }, '/');
    vi.stubEnv('NEXT_PUBLIC_LOCAL_JOURNEYS', '1');
    vi.stubEnv('NODE_ENV', 'production');
    recordJourney({ action: 'view' }, '/');
    expect(storage.size).toBe(0);
  });
});
