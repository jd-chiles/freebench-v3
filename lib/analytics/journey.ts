import type { SortCategory } from '@/lib/leaderboard/url-state';
import type { GeneratedStackConfig } from '@/lib/snippets/stack-generator';
import type { SnippetTab } from '@/lib/snippets/generator';
import type { ProviderSlug } from '@/lib/supabase/types';

export type JourneyAction =
  | { action: 'view'; entity?: string }
  | { action: 'search_used' | 'newsletter_subscribed' | 'newsletter_error' }
  | { action: 'task_selected'; category: SortCategory }
  | { action: 'setup_copied'; format: string }
  | { action: 'filter_changed'; filter: string; enabled: boolean }
  | { action: 'model_inspected'; model: string }
  | { action: 'compare_opened' | 'compare_added' | 'compare_removed' | 'compare_shared'; count: number }
  | { action: 'snippet_selected' | 'snippet_copied' | 'snippet_copy_failed'; format: SnippetTab['id']; model: string; provider: ProviderSlug }
  | { action: 'provider_handoff'; provider: string }
  | { action: 'stack_download_requested'; format: GeneratedStackConfig['id']; count: number };

const key = 'freebench:journey:v1';
const staticPages = new Set(['compare', 'stack', 'proxy', 'eval', 'pulse', 'changelog', 'status']);

function pageName(path: string) {
  if (path === '/') return 'leaderboard';
  const [, section, entity, rest] = path.split('/');
  if (section && !entity && staticPages.has(section)) return section;
  if (entity && rest === undefined) {
    if (section === 'models') return 'model';
    if (section === 'best') return 'task';
    if (section === 'providers') return 'provider';
  }
  return 'other';
}

function acquisition(referrer: string) {
  if (!referrer) return 'direct_or_unknown';
  try {
    const { origin, hostname } = new URL(referrer);
    if (origin === window.location.origin) return 'internal';
    for (const [domain, name] of [
      ['chatgpt.com', 'chatgpt'], ['perplexity.ai', 'perplexity'], ['claude.ai', 'claude'],
      ['bing.com', 'bing'], ['google.com', 'google'], ['github.com', 'github'],
    ] as const) {
      if (hostname === domain || hostname.endsWith('.' + domain)) return name;
    }
  } catch {
    return 'direct_or_unknown';
  }
  return 'other_referral';
}

type Step = JourneyAction & {
  visit: string; step: number; at: number; elapsedMs: number;
  landing: string; page: string; source: string;
};

function readSteps(storage: Storage): Step[] {
  try {
    const rows = JSON.parse(storage.getItem(key) ?? '[]');
    if (Array.isArray(rows) && rows.length <= 200 && rows.every(row =>
      row && typeof row.visit === 'string' && Number.isSafeInteger(row.step) &&
      Number.isFinite(row.at) && Number.isFinite(row.elapsedMs) &&
      typeof row.landing === 'string' && typeof row.source === 'string'
    )) return rows;
  } catch {
    // A damaged tab-local trace can be replaced on the next observation.
  }
  return [];
}

/** Opt-in usability trace. Stored in this browser tab only, never sent to analytics. */
export function recordJourney(action: JourneyAction, path?: string): void {
  if (process.env.NODE_ENV !== 'development' || process.env.NEXT_PUBLIC_LOCAL_JOURNEYS !== '1' ||
      typeof window === 'undefined') return;
  try {
    const storage = window.sessionStorage;
    const rows = readSteps(storage);
    const now = Date.now();
    const last = rows.at(-1);
    const continued = last && now >= last.at && now - last.at < 30 * 60_000 ? last : undefined;
    const page = pageName(path ?? window.location.pathname);
    const next: Step = {
      ...action, page, visit: continued?.visit ?? crypto.randomUUID(),
      step: (continued?.step ?? 0) + 1, at: now,
      elapsedMs: continued ? continued.elapsedMs + now - continued.at : 0,
      landing: continued?.landing ?? page, source: continued?.source ?? acquisition(document.referrer),
    };
    storage.setItem(key, JSON.stringify([...rows.slice(-199), next]));
  } catch {
    // A browser that denies storage still supports the normal product flow.
  }
}
