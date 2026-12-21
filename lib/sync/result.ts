export type SyncFinalStatus = 'success' | 'partial' | 'failed';

export interface SyncStatusError {
  source?: string;
}

/** Provider degradation can make a run partial; orchestration errors remain fatal. */
export function resolveSyncFinalStatus(
  errors: readonly SyncStatusError[],
  hasSuccessfulSource: boolean
): SyncFinalStatus {
  if (errors.length === 0) return 'success';
  if (errors.some((error) => error.source === 'orchestrator')) return 'failed';
  return hasSuccessfulSource ? 'partial' : 'failed';
}

/** Mark strict scheduled syncs failed for any incomplete persisted run. */
export function shouldFailSyncProcess(
  failOnPartial: boolean,
  status: SyncFinalStatus
): boolean {
  return status === 'failed' || (failOnPartial && status === 'partial');
}
