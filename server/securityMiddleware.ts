import type { NextFunction, Request, Response } from 'express';

const DEFAULT_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const ALL_CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;

export function sanitizeServerText(
  value: unknown,
  maxLen: number,
  preserveNewlines = false
): string {
  if (typeof value !== 'string') return '';
  let text = value.replace(
    preserveNewlines ? DEFAULT_CONTROL_CHARS_RE : ALL_CONTROL_CHARS_RE,
    preserveNewlines ? '' : ' '
  );
  // Strip HTML tags and stray angle brackets to prevent stored HTML/script payloads
  text = text
    .replace(/<[^>]*>?/g, '')
    .replace(/[<>]/g, '')
    .replace(/\b(?:javascript|vbscript|data:text\/html)\s*:/gi, '');
  text = preserveNewlines
    ? text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    : text.replace(/\s+/g, ' ').trim();
  return text.slice(0, maxLen);
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

function isAllowedOrigin(origin: string, req: Request, isProd: boolean): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const allowlist = new Set<string>();
  const appUrl = normalizeOrigin(process.env.APP_URL ?? '');
  if (appUrl) allowlist.add(appUrl);

  const configured = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => normalizeOrigin(s))
    .filter((s): s is string => Boolean(s));
  for (const item of configured) {
    allowlist.add(item);
  }

  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0]?.trim()
      : '';
  const hostHeader = forwardedHost || req.headers.host || '';
  if (hostHeader) {
    allowlist.add(`https://${hostHeader.toLowerCase()}`);
    if (!isProd) {
      allowlist.add(`http://${hostHeader.toLowerCase()}`);
    }
  }

  if (!isProd) {
    allowlist.add('http://localhost:3000');
    allowlist.add('http://127.0.0.1:3000');
  }

  return allowlist.has(normalized);
}

export function createSecurityHeadersMiddleware(isProd: boolean) {
  const scriptSrc = isProd
    ? "script-src 'self'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  const connectSrc = isProd
    ? "connect-src 'self' https://*.supabase.co wss://*.supabase.co"
    : "connect-src 'self' https://*.supabase.co wss://*.supabase.co ws://localhost:* ws://127.0.0.1:*";

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.supabase.co",
    connectSrc,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.usercontent.goog https://*.google.com",
  ].join('; ');

  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Content-Security-Policy', csp);

    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }

    if (isProd && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }

    next();
  };
}

export function createApiCorsMiddleware(isProd: boolean) {
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');

    if (typeof origin === 'string' && origin.trim().length > 0) {
      if (!isAllowedOrigin(origin, req, isProd)) {
        res.status(403).json({
          ok: false,
          errorCode: 'CORS_FORBIDDEN',
          message: 'Origin not allowed.',
        });
        return;
      }

      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Admin-Secret'
      );
      res.setHeader('Access-Control-Max-Age', '600');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
}) {
  const { windowMs, max, keyPrefix, message } = options;
  const store = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (store.size > 5000) {
      for (const [k, bucket] of store.entries()) {
        if (bucket.resetAt <= now) {
          store.delete(k);
        }
      }
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${clientIp}`;
    const existing = store.get(key);

    let bucket: RateBucket;
    if (!existing || existing.resetAt <= now) {
      bucket = { count: 1, resetAt: now + windowMs };
      store.set(key, bucket);
    } else {
      bucket = existing;
      bucket.count += 1;
    }

    const remaining = Math.max(0, max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({
        ok: false,
        errorCode: 'RATE_LIMITED',
        message: message ?? 'Too many requests. Please slow down and try again shortly.',
      });
      return;
    }

    next();
  };
}
