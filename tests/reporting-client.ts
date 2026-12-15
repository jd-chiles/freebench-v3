import { vi } from 'vitest';

export const insert = vi.fn().mockResolvedValue({ error: null });
export const lookup = vi.fn().mockResolvedValue({ data: [], error: null });
const query = {
  select() { return this; },
  eq() { return this; },
  gte() { return this; },
  limit: lookup,
  insert,
};
export const reportingClient = { from: () => query };
