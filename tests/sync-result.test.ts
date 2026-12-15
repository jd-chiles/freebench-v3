import { describe, expect, it } from 'vitest';
import { shouldFailSyncProcess } from '@/lib/sync/result';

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
});
