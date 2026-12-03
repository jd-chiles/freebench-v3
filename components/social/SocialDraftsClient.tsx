'use client';

import { useEffect, useState } from 'react';
import { Check, ExternalLink, EyeOff, RotateCcw, Send, Sparkles } from 'lucide-react';
import { CopyButton } from '@/components/CopyButton';
import type { SocialDraft, SocialDraftCategory } from '@/lib/social/generator';

interface SocialDraftsClientProps {
  drafts: SocialDraft[];
  isDemoData: boolean;
}

type DraftStatus = 'posted' | 'skipped';
type FilterGroup = 'all' | 'eval_result' | 'leaders_drops' | 'model_added' | 'kol_commentary' | 'leaderboard_recap';

const STORAGE_KEY = 'freebench_social_status_v1';

const CATEGORY_LABELS: Record<SocialDraftCategory, { label: string; style: string }> = {
  new_leader: {
    label: '#1 Leader',
    style: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  eval_result: {
    label: 'FB-Eval v2',
    style: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
  },
  model_dropped: {
    label: 'Dropped Alert',
    style: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
  model_added: {
    label: 'New Free Model',
    style: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
  },
  quota_changed: {
    label: 'Quota Alert',
    style: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  },
  provider_degraded: {
    label: 'Provider Alert',
    style: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  },
  kol_commentary: {
    label: 'KOL / Release',
    style: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  leaderboard_recap: {
    label: 'Recap',
    style: 'border-zinc-700 bg-zinc-800/80 text-zinc-200',
  },
};

function countXCharsClient(text: string): number {
  const withoutUrls = text.replace(/https?:\/\/\S+/g, (url) => 'x'.repeat(Math.min(23, url.length)));
  const urlMatches = text.match(/https?:\/\/\S+/g) ?? [];
  let delta = 0;
  for (const url of urlMatches) {
    delta += 23 - Math.min(23, url.length);
  }
  return withoutUrls.length + delta;
}

/**
 * Interactive 1-click "Post to X" studio for reviewing, editing, and publishing
 * auto-generated FreeBench social drafts.
 */
export function SocialDraftsClient({ drafts, isDemoData }: SocialDraftsClientProps) {
  const [filter, setFilter] = useState<FilterGroup>('all');
  const [hideHandled, setHideHandled] = useState(true);
  const [statuses, setStatuses] = useState<Record<string, DraftStatus>>({});
  const [editedText, setEditedText] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          setStatuses(parsed as Record<string, DraftStatus>);
        }
      }
    } catch {
      // Ignore storage read errors in restricted browsers.
    }
  }, []);

  function updateStatus(eventKey: string, next: DraftStatus | null) {
    setStatuses((prev) => {
      const copy = { ...prev };
      if (next === null) {
        delete copy[eventKey];
      } else {
        copy[eventKey] = next;
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
      } catch {
        // Ignore storage write errors.
      }
      return copy;
    });
  }

  const visibleDrafts = drafts.filter((d) => {
    const status = statuses[d.eventKey];
    if (hideHandled && status) return false;
    if (filter === 'all') return true;
    if (filter === 'leaders_drops') {
      return (
        d.category === 'new_leader' ||
        d.category === 'model_dropped' ||
        d.category === 'quota_changed'
      );
    }
    return d.category === filter;
  });

  const postedCount = Object.values(statuses).filter((s) => s === 'posted').length;

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'All Drafts'],
              ['eval_result', 'FB-Eval'],
              ['leaders_drops', 'Leaders, Drops & Quota'],
              ['model_added', 'New Models'],
              ['kol_commentary', 'KOL Radar'],
              ['leaderboard_recap', 'Recap'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                filter === id
                  ? 'bg-emerald-500 font-semibold text-zinc-950'
                  : 'bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs">
          {isDemoData ? (
            <span className="font-mono text-[11px] text-amber-300">Seed Snapshot</span>
          ) : null}
          <span className="font-mono text-[11px] text-zinc-400">
            Posted: <strong className="text-emerald-400">{postedCount}</strong>
          </span>
          <button
            type="button"
            onClick={() => setHideHandled((v) => !v)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300 hover:border-zinc-700"
          >
            {hideHandled ? 'Show Posted/Skipped' : 'Hide Posted/Skipped'}
          </button>
        </div>
      </div>

      {/* Draft Cards */}
      {visibleDrafts.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/30 p-8 text-center text-sm text-zinc-400">
          All matching drafts have been marked posted or skipped. Click{' '}
          <strong className="text-zinc-200">Show Posted/Skipped</strong> to review history.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleDrafts.map((draft) => {
            const text = editedText[draft.eventKey] ?? draft.text;
            const charCount = countXCharsClient(text);
            const overLimit = charCount > 280;
            const intentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
            const status = statuses[draft.eventKey];
            const badge = CATEGORY_LABELS[draft.category];

            return (
              <article
                key={draft.eventKey}
                className={`flex flex-col justify-between space-y-3 rounded-xl border p-4 ${
                  status === 'posted'
                    ? 'border-emerald-500/30 bg-emerald-950/10 opacity-75'
                    : status === 'skipped'
                      ? 'border-zinc-800 bg-zinc-950/40 opacity-60'
                      : 'border-zinc-800 bg-zinc-900/40'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                      <span className="truncate text-xs font-semibold text-zinc-100">
                        {draft.title}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[11px] ${
                        overLimit ? 'font-semibold text-rose-400' : 'text-zinc-400'
                      }`}
                    >
                      {charCount} / 280
                    </span>
                  </div>

                  <textarea
                    value={text}
                    onChange={(e) =>
                      setEditedText((prev) => ({ ...prev, [draft.eventKey]: e.target.value }))
                    }
                    rows={6}
                    aria-label={`Edit post for ${draft.title}`}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-sans text-xs leading-relaxed text-zinc-100 focus:border-emerald-500/60 focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                    <a
                      href={draft.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-emerald-400"
                    >
                      <span>Source link</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {draft.ogImageUrl ? (
                      <a
                        href={draft.ogImageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-cyan-400"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>View OG card</span>
                      </a>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={intentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => updateStatus(draft.eventKey, 'posted')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Post to X</span>
                    </a>
                    <CopyButton text={text} label="Copy" />
                  </div>

                  <div className="flex items-center gap-1.5">
                    {status ? (
                      <button
                        type="button"
                        onClick={() => updateStatus(draft.eventKey, null)}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-700"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => updateStatus(draft.eventKey, 'posted')}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-emerald-300 hover:border-emerald-500/40"
                        >
                          <Check className="h-3 w-3" />
                          <span>Mark Posted</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateStatus(draft.eventKey, 'skipped')}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-400 hover:border-zinc-700"
                        >
                          <EyeOff className="h-3 w-3" />
                          <span>Skip</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
