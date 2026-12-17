import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://bwhyeeojbvpmlxaaoxqj.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_dU0llYU4GWNLkvYj1uTNmg_h_8lDnJz';

export function getServerSupabaseConfig() {
  const url =
    (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim() ||
    DEFAULT_SUPABASE_URL;
  const anonKey =
    (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim() ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceRoleKey };
}

export interface VerifiedServerSession {
  ok: boolean;
  status?: number;
  message?: string;
  userId?: string;
  userAppMetadata?: Record<string, unknown>;
  userClient?: SupabaseClient;
  adminClient?: SupabaseClient | null;
}

/**
 * Verifies the caller's Supabase Auth Bearer JWT on the server and returns
 * a user-scoped client (enforcing PostgreSQL RLS auth.uid()) plus an optional
 * admin client when SUPABASE_SERVICE_ROLE_KEY is configured in server env.
 */
export async function verifySupabaseAuthHeader(
  authHeader: string | undefined
): Promise<VerifiedServerSession> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      message: 'Authentication required. Please sign in with your BreakLoop account.',
    };
  }

  const accessToken = authHeader.slice('Bearer '.length).trim();
  if (!accessToken) {
    return {
      ok: false,
      status: 401,
      message: 'Missing Supabase session token. Please sign in again.',
    };
  }

  const { url, anonKey, serviceRoleKey } = getServerSupabaseConfig();
  const userClient = createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  try {
    const { data, error } = await userClient.auth.getUser(accessToken);
    if (error || !data?.user?.id) {
      return {
        ok: false,
        status: 401,
        message: 'Your session is invalid or expired. Please sign in again.',
      };
    }

    const adminClient = serviceRoleKey
      ? createClient(url, serviceRoleKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        })
      : null;

    return {
      ok: true,
      userId: data.user.id,
      userAppMetadata: (data.user.app_metadata ?? {}) as Record<string, unknown>,
      userClient,
      adminClient,
    };
  } catch {
    return {
      ok: false,
      status: 503,
      message: 'Unable to verify Supabase authentication right now.',
    };
  }
}
