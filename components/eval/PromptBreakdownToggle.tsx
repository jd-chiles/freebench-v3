'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PromptBreakdownMatrix } from '@/components/eval/PromptBreakdownMatrix';
import type { EvalPromptResultRecord } from '@/lib/supabase/types';

interface PromptBreakdownToggleProps {
  results: EvalPromptResultRecord[];
  passedCount: number;
  totalCount: number;
}

/**
 * Expandable toggle on model detail pages for inspecting per-prompt FB-Eval results.
 */
export function PromptBreakdownToggle({
  results,
  passedCount,
  totalCount,
}: PromptBreakdownToggleProps) {
  const [open, setOpen] = useState(false);

  if (results.length === 0) return null;

  return (
    <div className="mt-3 border-t border-violet-500/20 pt-2.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-violet-200 hover:text-violet-100"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <span>
          {open ? 'Hide' : 'Inspect'} per-prompt breakdown ({passedCount}/{totalCount} passed)
        </span>
      </button>

      {open ? (
        <div className="mt-3">
          <PromptBreakdownMatrix results={results} />
        </div>
      ) : null}
    </div>
  );
}
