import { describe, expect, it } from 'vitest';
import { resolveSyncFinalStatus, shouldFailSyncProcess } from '@/lib/sync/result';

describe('strict scheduled sync result', () => {
  it('keeps successful runs green in strict mode', () => {
    expect(shouldFailSyncProcess(true, 'success')).toBe(false);
  });

  it('always fails unsuccessful runs and enforces strict partial handling', () => {
    expect(shouldFailSyncProcess(true, 'partial')).toBe(true);
    expect(shouldFailSyncProcess(true, 'failed')).toBe(true);
    expect(shouldFailSyncProcess(false, 'failed')).toBe(true);
    expect(shouldFailSyncProcess(false, 'partial')).toBe(false);
  });

  it('tolerates provider-only partial outcomes while failing orchestration errors', () => {
    expect(resolveSyncFinalStatus([{ source: 'provider-a' }], true)).toBe('partial');
    expect(resolveSyncFinalStatus([{ source: 'provider-a' }], false)).toBe('failed');
    expect(resolveSyncFinalStatus([{ source: 'orchestrator' }], true)).toBe('failed');
    expect(resolveSyncFinalStatus([{ source: 'provider-a' }, { source: 'orchestrator' }], true)).toBe('failed');
    expect(shouldFailSyncProcess(false, resolveSyncFinalStatus([{ source: 'orchestrator' }], true))).toBe(true);
  });
});
