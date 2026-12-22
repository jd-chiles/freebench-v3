export type SyncFinalStatus = 'success' | 'partial' | 'failed';

export interface SyncStepSummary {
  status: SyncFinalStatus;
  providersSucceeded: number;
  providersFailed: number;
  benchmarksUpdated: number;
  pulseItemsAdded: number;
  errorCount: number;
  lastSuccessfulAt: string | null;
}

/** Mark strict scheduled syncs failed for any incomplete persisted run. */
export function shouldFailSyncProcess(
  failOnPartial: boolean,
  status: SyncFinalStatus
): boolean {
  return status === 'failed' || (failOnPartial && status === 'partial');
}

export function formatSyncStepSummary(summary: SyncStepSummary): string {
  return [
    `### Sync ${summary.status}`,
    `Providers succeeded: ${summary.providersSucceeded}, failed: ${summary.providersFailed}. ` +
      `Updated benchmarks: ${summary.benchmarksUpdated}. Pulse items: ${summary.pulseItemsAdded}. Errors: ${summary.errorCount}.`,
    `Last successful sync: ${summary.lastSuccessfulAt ?? 'none recorded'}.`,
    '',
  ].join('\n');
}
