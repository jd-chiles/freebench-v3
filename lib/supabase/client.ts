import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Creates the public-key Supabase client for Next.js Server Components and
 * public route handlers. Route handlers can perform operations allowed by RLS;
 * this client does not bypass database policies. Returns null when Supabase
 * environment variables are unset so local and preview builds can use fallback data.
 */
export function getSupabaseAnonClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return null;
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

