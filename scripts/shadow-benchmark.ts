import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fetchLiveBench2Evidence, LIVEBENCH2_ATTRIBUTION, LIVEBENCH2_RELEASE } from '@/lib/benchmarks/shadow/livebench2';
import { BFCL_V4_ATTRIBUTION, BFCL_V4_RELEASE, BFCL_V4_SOURCE_URL, fetchBfclV4Evidence } from '@/lib/benchmarks/shadow/bfcl-v4';
import type { BenchmarkEvidence } from '@/lib/benchmarks/shadow-evidence';
import { normalizeModelId } from '@/lib/normalization/normalize';
import { computeShadowCategoryScores } from '@/lib/scoring/shadow-benchmark';

interface ExportDocument {
  generated_at: string;
  release: string;
  attribution: string;
  source_url: string;
  evidence: BenchmarkEvidence[];
  category_scores: ReturnType<typeof computeShadowCategoryScores>;
  unmatched_raw_model_ids: string[];
  ambiguous_raw_model_ids: string[];
}

function parseOutputPath(args: string[]): string | null {
  const outputIndex = args.indexOf('--output');
  if (outputIndex < 0) return null;
  const outputPath = args[outputIndex + 1];
  if (!outputPath || outputPath.startsWith('--')) {
    throw new Error('--output requires a file path');
  }
  return outputPath;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const jsonOutput = args.includes('--json');
  const sourceIndex = args.indexOf('--source');
  const requestedSource = sourceIndex >= 0 ? args[sourceIndex + 1] : 'livebench2';
  if (requestedSource !== 'livebench2' && requestedSource !== 'bfcl') {
    throw new Error('--source must be livebench2 or bfcl');
  }
  const source = requestedSource;
  const release = source === 'bfcl' ? BFCL_V4_RELEASE : LIVEBENCH2_RELEASE;
  const attribution = source === 'bfcl' ? BFCL_V4_ATTRIBUTION : LIVEBENCH2_ATTRIBUTION;
  const sourceUrl = source === 'bfcl' ? BFCL_V4_SOURCE_URL : `https://livebench.ai/data/${LIVEBENCH2_RELEASE}/table.csv`;
  const outputPath = parseOutputPath(args);
  const rawEvidence = source === 'bfcl' ? await fetchBfclV4Evidence() : await fetchLiveBench2Evidence();
  const normalized = rawEvidence.map((row) => normalizeModelId(row.raw_model_id));
  const rawIdsByCanonical = new Map<string, Set<string>>();
  normalized.forEach((mapped, index) => {
    if (!mapped.matched) return;
    const rawIds = rawIdsByCanonical.get(mapped.canonicalId) ?? new Set<string>();
    rawIds.add(rawEvidence[index]?.raw_model_id ?? '');
    rawIdsByCanonical.set(mapped.canonicalId, rawIds);
  });
  const evidence = rawEvidence.map((row): BenchmarkEvidence => {
    const mapped = normalizeModelId(row.raw_model_id);
    if (!mapped.matched) {
      return {
        ...row,
        model_match_status: 'unmatched',
        canonical_id: null,
        model_match_confidence: null,
      };
    }
    if (source === 'bfcl' && (rawIdsByCanonical.get(mapped.canonicalId)?.size ?? 0) > 1) {
      return {
        ...row,
        model_match_status: 'ambiguous',
        canonical_id: null,
        model_match_confidence: null,
        protocol_metadata: { ...row.protocol_metadata, match_note: 'Multiple BFCL evaluation modes resolve to this canonical alias; retained as ambiguous.' },
      };
    }
    return {
      ...row,
      model_match_status: 'matched',
      canonical_id: mapped.canonicalId,
      model_match_confidence: null,
      protocol_metadata: {
        ...row.protocol_metadata,
        match_method: 'configured normalized alias',
      },
    };
  });

  const document: ExportDocument = {
    generated_at: new Date().toISOString(),
    release,
    attribution,
    source_url: sourceUrl,
    evidence,
    category_scores: computeShadowCategoryScores(evidence),
    unmatched_raw_model_ids: [...new Set(
      evidence.filter((row) => row.model_match_status === 'unmatched').map((row) => row.raw_model_id)
    )].sort(),
    ambiguous_raw_model_ids: [...new Set(
      evidence.filter((row) => row.model_match_status === 'ambiguous').map((row) => row.raw_model_id)
    )].sort(),
  };

  if (outputPath) {
    const resolvedOutputPath = resolve(outputPath);
    mkdirSync(dirname(resolvedOutputPath), { recursive: true });
    writeFileSync(resolvedOutputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  }

  if (jsonOutput) {
    process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
    return;
  }

  const matchedModels = new Set(
    document.category_scores.map((row) => row.canonical_id)
  );
  const categories = new Set(document.category_scores.map((row) => row.category));
  process.stdout.write(
    [
      `${source === 'bfcl' ? 'BFCL V4' : 'LiveBench 2.0'} shadow release ${document.release}`,
      `Evidence rows: ${document.evidence.length}`,
      `Matched canonical models with category evidence: ${matchedModels.size}`,
      `Unmatched raw model IDs: ${document.unmatched_raw_model_ids.length}`,
      `Ambiguous raw model IDs: ${document.ambiguous_raw_model_ids.length}`,
      `Categories with evidence: ${[...categories].sort().join(', ') || 'none'}`,
      `Attribution: ${document.attribution}`,
      ...(outputPath ? [`JSON export: ${resolve(outputPath)}`] : []),
      'No overall FreeBench score is computed.',
    ].join('\n') + '\n'
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown shadow benchmark error';
  process.stderr.write(`Shadow benchmark failed: ${message}\n`);
  process.exitCode = 1;
});
