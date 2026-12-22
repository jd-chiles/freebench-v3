import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fetchLiveBench2Evidence, LIVEBENCH2_ATTRIBUTION, LIVEBENCH2_RELEASE } from '@/lib/benchmarks/shadow/livebench2';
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
  const outputPath = parseOutputPath(args);
  const evidence = (await fetchLiveBench2Evidence()).map((row): BenchmarkEvidence => {
    const mapped = normalizeModelId(row.raw_model_id);
    if (!mapped.matched) {
      return {
        ...row,
        model_match_status: 'unmatched',
        canonical_id: null,
        model_match_confidence: null,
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
    release: LIVEBENCH2_RELEASE,
    attribution: LIVEBENCH2_ATTRIBUTION,
    source_url: `https://livebench.ai/data/${LIVEBENCH2_RELEASE}/table.csv`,
    evidence,
    category_scores: computeShadowCategoryScores(evidence),
    unmatched_raw_model_ids: [...new Set(
      evidence.filter((row) => row.model_match_status !== 'matched').map((row) => row.raw_model_id)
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
      `LiveBench 2.0 shadow release ${document.release}`,
      `Evidence rows: ${document.evidence.length}`,
      `Matched canonical models with category evidence: ${matchedModels.size}`,
      `Unmatched raw model IDs: ${document.unmatched_raw_model_ids.length}`,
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
