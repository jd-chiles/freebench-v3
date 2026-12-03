export function isBenchmarkPercentage(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

const DECIMAL_PERCENTAGE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:\s*%)?$/;

/** Reads a source score expressed on a 0–100 scale. Missing or malformed values have no score. */
export function parseBenchmarkPercentage(rawValue: unknown): number | null {
  let score: number;
  if (typeof rawValue === 'number') {
    score = rawValue;
  } else if (typeof rawValue === 'string') {
    const cell = rawValue.trim();
    if (!DECIMAL_PERCENTAGE.test(cell)) return null;
    score = Number(cell.replace(/%$/, '').trim());
  } else {
    return null;
  }

  return isBenchmarkPercentage(score) ? score : null;
}
