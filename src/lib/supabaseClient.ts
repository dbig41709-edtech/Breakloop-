import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
  getSupabaseClient,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  supabase,
} from '../supabaseClient.js';

export {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
  getSupabaseClient,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  supabase,
};

export interface SupabaseConnectionCheck {
  ok: boolean;
  authReachable: boolean;
  schemaReady: boolean;
  message: string;
}

export function isMissingSchemaError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = (error.code ?? '').toUpperCase();
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

export function formatSupabaseError(
  error: unknown,
  fallback = 'Supabase connection error.'
): string {
  if (!error || typeof error !== 'object') return fallback;
  const errObj = error as { message?: string; code?: string; status?: number };
  if (isMissingSchemaError(errObj)) {
    return 'Cloud database tables are not created yet. Run the SQL migration in your Supabase SQL Editor.';
  }
  const code = (errObj.code ?? '').toUpperCase();
  const msg = errObj.message ?? '';
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return 'Permission denied by database security rules.';
  }
  if (/invalid login credentials|email not confirmed|user already registered|password/i.test(msg)) {
    return msg;
  }
  if (/postgres|pg_|constraint|syntax error|duplicate key/i.test(msg)) {
    return fallback;
  }
  if (msg) {
    return msg.slice(0, 180);
  }
  return fallback;
}

export async function checkSupabaseConnection(): Promise<SupabaseConnectionCheck> {
  try {
    const { error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr) {
      return {
        ok: false,
        authReachable: false,
        schemaReady: false,
        message: formatSupabaseError(sessionErr, 'Unable to reach Supabase Auth.'),
      };
    }

    const { error: tableErr } = await supabase
      .from('student_profiles')
      .select('user_id')
      .limit(1);

    if (tableErr) {
      if (isMissingSchemaError(tableErr)) {
        return {
          ok: true,
          authReachable: true,
          schemaReady: false,
          message:
            'Connected to Supabase Auth. Run supabase/migrations/20261214_breakloop_schema.sql in Supabase SQL Editor to enable table sync.',
        };
      }
      return {
        ok: true,
        authReachable: true,
        schemaReady: true,
        message: formatSupabaseError(
          tableErr,
          'Connected to Supabase Auth; table access restricted by RLS.'
        ),
      };
    }

    return {
      ok: true,
      authReachable: true,
      schemaReady: true,
      message: 'Connected to Supabase Auth and PostgreSQL tables.',
    };
  } catch (err) {
    return {
      ok: false,
      authReachable: false,
      schemaReady: false,
      message: formatSupabaseError(err, 'Network error connecting to Supabase.'),
    };
  }
}
