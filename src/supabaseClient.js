import { createClient } from '@supabase/supabase-js';

export const DEFAULT_SUPABASE_URL = 'https://bwhyeeojbvpmlxaaoxqj.supabase.co';
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_dU0llYU4GWNLkvYj1uTNmg_h_8lDnJz';

const envUrl = import.meta.env?.VITE_SUPABASE_URL?.trim();
const envAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY?.trim();

export const SUPABASE_URL = envUrl || DEFAULT_SUPABASE_URL;
export const SUPABASE_PUBLISHABLE_KEY = envAnonKey || DEFAULT_SUPABASE_PUBLISHABLE_KEY;

/** @type {import('@supabase/supabase-js').SupabaseClient | null} */
let singletonClient = null;

/**
 * Returns the single shared Supabase client instance for BreakLoop.
 * @returns {import('@supabase/supabase-js').SupabaseClient}
 */
export function getSupabaseClient() {
  if (!singletonClient) {
    singletonClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'breakloop_supabase_auth_v1',
      },
    });
  }
  return singletonClient;
}

export const supabase = getSupabaseClient();
