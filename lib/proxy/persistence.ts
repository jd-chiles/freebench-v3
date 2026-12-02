import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { PersistedReliabilityState } from '@/lib/router/reliability';

/**
 * Loads a persisted reliability snapshot from disk if present and valid.
 */
export function loadReliabilitySnapshot(filePath: string): PersistedReliabilityState | null {
  try {
    if (!existsSync(filePath)) return null;
    const raw = readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as PersistedReliabilityState;
  } catch {
    return null;
  }
}

/**
 * Writes a reliability snapshot atomically (creating parent directories if needed).
 */
export function saveReliabilitySnapshot(
  filePath: string,
  state: PersistedReliabilityState
): void {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    renameSync(tmpPath, filePath);
  } catch {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors.
    }
  }
}

export interface DebouncedReliabilitySaver {
  schedule: () => void;
  flush: () => void;
  dispose: () => void;
}

/**
 * Creates a debounced disk saver for `ReliabilityEngine` state.
 */
export function createDebouncedReliabilitySaver(
  filePath: string,
  getState: () => PersistedReliabilityState,
  delayMs: number = 1_500
): DebouncedReliabilitySaver {
  let timer: NodeJS.Timeout | null = null;
  let dirty = false;

  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!dirty) return;
    dirty = false;
    saveReliabilitySnapshot(filePath, getState());
  };

  const schedule = () => {
    dirty = true;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      flush();
    }, delayMs);
    timer.unref?.();
  };

  const dispose = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return { schedule, flush, dispose };
}
