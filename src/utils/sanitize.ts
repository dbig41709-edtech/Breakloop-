const DEFAULT_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const ALL_CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;

export function sanitizePlainText(
  value: unknown,
  maxLen = 500,
  preserveNewlines = false
): string {
  if (typeof value !== 'string') return '';
  let text = value.replace(
    preserveNewlines ? DEFAULT_CONTROL_CHARS_RE : ALL_CONTROL_CHARS_RE,
    preserveNewlines ? '' : ' '
  );
  text = text
    .replace(/<[^>]*>?/g, '')
    .replace(/[<>]/g, '')
    .replace(/\b(?:javascript|vbscript|data:text\/html)\s*:/gi, '');
  text = preserveNewlines
    ? text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    : text.replace(/\s+/g, ' ').trim();
  return text.slice(0, maxLen);
}

export function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateSignupPassword(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include both letters and numbers.';
  }
  return null;
}

function stripUnsafeObjectKeys<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    clean[key] = val;
  }
  return clean as T;
}

export function safeParseStoredObject<T extends object>(
  raw: string | null
): Partial<T> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return stripUnsafeObjectKeys(parsed as Record<string, unknown>) as Partial<T>;
  } catch {
    return null;
  }
}

export function safeParseStoredArray<T>(raw: string | null): T[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed as T[];
  } catch {
    return null;
  }
}
