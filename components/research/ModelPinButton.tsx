'use client';

import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { loadMyStack, saveMyStack, togglePinnedModel } from '@/lib/providers/my-stack';

interface ModelPinButtonProps {
  model: {
    canonical_id: string;
    display_name: string;
    freebench_score: number | null;
  };
}

export function ModelPinButton({ model }: ModelPinButtonProps) {
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    setPinned(loadMyStack().some((item) => item.canonicalId === model.canonical_id));
  }, [model.canonical_id]);

  function togglePin() {
    const next = togglePinnedModel(loadMyStack(), model);
    saveMyStack(next);
    setPinned(next.some((item) => item.canonicalId === model.canonical_id));
  }

  return (
    <button
      type="button"
      aria-label={`${pinned ? 'Remove' : 'Save'} ${model.display_name} ${pinned ? 'from' : 'to'} your pinned stack`}
      aria-pressed={pinned}
      onClick={togglePin}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${pinned ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-zinc-700 bg-zinc-950 text-zinc-500 hover:border-amber-300 hover:text-amber-700'}`}
    >
      <Star aria-hidden="true" className="h-3.5 w-3.5" fill={pinned ? 'currentColor' : 'none'} />
    </button>
  );
}
