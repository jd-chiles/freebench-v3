import type { ReactNode } from 'react';

export function PageIntro({ title, description }: { title: ReactNode; description: ReactNode }) {
  return (
    <header className="space-y-1.5 px-4">
      <h1 className="text-[22px] font-extrabold tracking-tight text-zinc-50 sm:text-[26px]">{title}</h1>
      <p className="max-w-3xl text-[12px] leading-[1.4] text-zinc-300 sm:text-[13px] sm:leading-[1.45]">{description}</p>
    </header>
  );
}
