import { describe, expect, it } from 'vitest';
import { formatSyncStepSummary, resolveSyncFinalStatus, shouldFailSyncProcess } from '@/lib/sync/result';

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

describe('sync step summary', () => {
  it('reports persisted work counts and the last fully successful update', () => {
    expect(formatSyncStepSummary({
      status: 'partial',
      providersSucceeded: 3,
      providersFailed: 1,
      benchmarksUpdated: 2,
      pulseItemsAdded: 4,
      errorCount: 1,
      lastSuccessfulAt: '2026-12-22T15:00:00.000Z',
    })).toBe(
      '### Sync partial\n' +
        'Providers succeeded: 3, failed: 1. Updated benchmarks: 2. Pulse items: 4. Errors: 1.\n' +
        'Last successful sync: 2026-12-22T15:00:00.000Z.\n'
    );
  });

  it('clearly labels an installation with no successful sync yet', () => {
    expect(formatSyncStepSummary({
      status: 'failed',
      providersSucceeded: 0,
      providersFailed: 1,
      benchmarksUpdated: 0,
      pulseItemsAdded: 0,
      errorCount: 1,
      lastSuccessfulAt: null,
    })).toContain('Last successful sync: none recorded.');
  });
});
