'use client';

import { useState } from 'react';
import models from './gateway-models.json';

export function GatewayModels() {
  const [query, setQuery] = useState('');
  const matches = models.filter(id => id.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="space-y-3 rounded-lg border border-zinc-800 p-4">
      <h2 className="text-lg font-semibold text-zinc-100">Models eligible for free credits</h2>
      <input type="search" aria-label="Filter by provider or model ID" placeholder="Filter by provider or model ID"
        className="w-full rounded border border-zinc-600 bg-zinc-950 px-3 py-2 text-zinc-100 focus:outline-emerald-400"
        value={query} onChange={event => setQuery(event.target.value)} />
      <p role="status">{matches.length} of {models.length} IDs in this snapshot. Confirm eligibility in the live directory before use.</p>
      <ul className="max-h-60 space-y-2 overflow-y-auto font-mono text-sm text-emerald-300" tabIndex={0} aria-label="Matching model IDs">
        {matches.map(id => <li key={id} className="break-all">{id}</li>)}
      </ul>
    </section>
  );
}
