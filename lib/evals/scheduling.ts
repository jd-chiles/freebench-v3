type Offering = { provider_slug: string; provider_model_id: string };
type Attempt = Offering & { overall_score: number | null };

function key(o: Offering): string {
  return JSON.stringify([o.provider_slug, o.provider_model_id]);
}

// Rows arrive newest first. A subsequent completion clears a previous failure.
export function recentFailures(rows: Attempt[]): Set<string> {
  const latest = new Map<string, number | null>();
  for (const row of rows) {
    if (!latest.has(key(row))) latest.set(key(row), row.overall_score);
  }
  return new Set([...latest].filter(([, score]) => score === null).map(([id]) => id));
}

export function preferAvailable<T extends Offering>(options: T[], failures: Set<string>): T[] {
  return [...options].sort((a, b) => Number(failures.has(key(a))) - Number(failures.has(key(b))));
}

export function scheduledBatch<T>(
  candidates: T[], options: (candidate: T) => Offering[], failures: Set<string>, limit: number,
): T[] {
  const ranked = candidates.map((candidate) => ({
    candidate, best: preferAvailable(options(candidate), failures)[0],
  }));
  const selected: T[] = [];
  const used = new Set<string>();
  // Preserve frontier order within each tier and retry older failures first
  // once they age out of the history window.
  for (const failed of [false, true]) {
    const repeats: T[] = [];
    for (const { candidate, best } of ranked) {
      if (!best || failures.has(key(best)) !== failed) continue;
      if (used.has(best.provider_slug)) repeats.push(candidate);
      else {
        selected.push(candidate);
        used.add(best.provider_slug);
      }
    }
    selected.push(...repeats);
  }
  return selected.slice(0, limit);
}

export function providerCooldown(reason: string): boolean {
  if (/PAID_MODEL_AUTH_REQUIRED/i.test(reason)) return false;
  return /\bHTTP\s+(401|402|429)\b|rate.?limit|quota|payment_method_required/i.test(reason);
}
