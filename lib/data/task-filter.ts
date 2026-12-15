import type { LeaderboardModel } from '@/lib/supabase/types';

export function filterModelsForTask(models: LeaderboardModel[], taskSlug: string): LeaderboardModel[] {
  const byMetric = (
    list: LeaderboardModel[],
    getter: (m: LeaderboardModel) => number | null
  ): LeaderboardModel[] =>
    [...list]
      .filter((m) => getter(m) !== null)
      .sort((a, b) => (getter(b) ?? -1) - (getter(a) ?? -1));

  switch (taskSlug) {
    case 'agentic-coding':
      return byMetric(
        models.filter((m) => m.supports_tools !== false),
        (m) => m.agentic_coding_score
      );
    case 'coding':
      return byMetric(models, (m) => m.livebench_coding);
    case 'reasoning':
      return byMetric(models, (m) => m.livebench_reasoning);
    case 'math':
      return byMetric(models, (m) => m.livebench_math);
    case 'tool-calling':
      return byMetric(
        models.filter((m) => m.supports_tools === true),
        (m) => m.bfcl_overall
      );
    case 'vision':
      return [...models]
        .filter((m) => m.supports_vision === true)
        .sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
    case 'long-context':
      return [...models]
        .filter((m) => (m.context_window ?? 0) >= 128_000)
        .sort((a, b) => {
          const ctxDiff = (b.context_window ?? 0) - (a.context_window ?? 0);
          return ctxDiff !== 0 ? ctxDiff : (b.freebench_score ?? -1) - (a.freebench_score ?? -1);
        });
    case 'always-free':
      return models
        .map((m) => ({
          ...m,
          providers: m.providers.filter((p) => p.tier_type === 'always_free'),
        }))
        .filter((m) => m.providers.length > 0)
        .sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
    case 'privacy':
      return models
        .map((m) => ({
          ...m,
          providers: m.providers.filter((p) => !p.trains_on_data),
        }))
        .filter((m) => m.providers.length > 0)
        .sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
    case 'open-weights':
      return [...models]
        .filter((m) => m.is_open_weights === true)
        .sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
    default:
      return [...models].sort((a, b) => (b.freebench_score ?? -1) - (a.freebench_score ?? -1));
  }
}
