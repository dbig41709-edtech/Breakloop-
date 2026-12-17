import { AnonIdentity } from '../types/community';

const ADJECTIVES = [
  'Quiet',
  'Cobalt',
  'Prism',
  'Lucid',
  'Steady',
  'Violet',
  'Calm',
  'Swift',
  'Keen',
  'Solar',
  'Bright',
  'Focused',
];

const NOUNS = [
  'Orbital',
  'Synapse',
  'Photon',
  'Ribosome',
  'Vector',
  'Catalyst',
  'Neuron',
  'Quanta',
  'Helix',
  'Pendulum',
  'Isotope',
  'Mitosis',
];

export function generateAnonIdentity(): AnonIdentity {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(11 + Math.random() * 88);
  return {
    id: `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    handle: `${adj}${noun}${num}`,
    paletteIndex: Math.floor(Math.random() * 6),
    patternIndex: Math.floor(Math.random() * 4),
  };
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_REGEX = /(?:\+?\d[\d\s\-()]{8,}\d)/;
const HANDLE_OR_LINK_REGEX = /(?:https?:\/\/|www\.|t\.me\/|wa\.me\/|instagram\.com)/i;
const BLOCKED_TERMS = ['buy followers', 'telegram channel', 'leak paper', 'whatsapp group', 'dm for paid'];

export interface ContentValidationResult {
  ok: boolean;
  reason?: string;
}

export function validateAnonymousContent(text: string): ContentValidationResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Please write a message before posting.' };
  }
  if (EMAIL_REGEX.test(trimmed)) {
    return {
      ok: false,
      reason: 'Privacy guard: remove email addresses so your identity stays anonymous.',
    };
  }
  if (PHONE_REGEX.test(trimmed)) {
    return {
      ok: false,
      reason: 'Privacy guard: phone numbers are blocked to protect student anonymity.',
    };
  }
  if (HANDLE_OR_LINK_REGEX.test(trimmed)) {
    return {
      ok: false,
      reason: 'External links and social handles are not allowed in anonymous discussions.',
    };
  }
  const lower = trimmed.toLowerCase();
  if (BLOCKED_TERMS.some((term) => lower.includes(term))) {
    return {
      ok: false,
      reason: 'Spam protection: promotional or off-platform group links are not permitted.',
    };
  }
  // Excessive repeated character spam check (e.g. aaaaaaaa)
  if (/(.)\1{7,}/.test(trimmed)) {
    return {
      ok: false,
      reason: 'Please keep your post clear and avoid repeated character spam.',
    };
  }
  return { ok: true };
}
