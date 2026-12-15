export type SyncFinalStatus = 'success' | 'partial' | 'failed';

/** Mark strict scheduled syncs failed for any incomplete persisted run. */
export function shouldFailSyncProcess(
  failOnPartial: boolean,
  status: SyncFinalStatus
): boolean {
  return status === 'failed' || (failOnPartial && status === 'partial');
}
