import { useEffect, useId, useState } from 'react';
import { getSignedFileUrl } from '../services/supabaseStorage';

interface AnonAvatarProps {
  paletteIndex: number;
  patternIndex: number;
  size?: number;
  label?: string;
  imagePath?: string;
}

const PALETTES = [
  ['#2563EB', '#4F46E5'],
  ['#4F46E5', '#7C3AED'],
  ['#0284C7', '#2563EB'],
  ['#6366F1', '#8B5CF6'],
  ['#1D4ED8', '#6D28D9'],
  ['#0F766E', '#2563EB'],
];

export function AnonAvatar({
  paletteIndex,
  patternIndex,
  size = 36,
  label = 'Anonymous student avatar',
  imagePath,
}: AnonAvatarProps) {
  const uid = useId().replace(/:/g, '');
  const [from, to] = PALETTES[Math.abs(paletteIndex) % PALETTES.length];
  const pattern = Math.abs(patternIndex) % 4;
  const gradId = `anon-av-${uid}`;
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!imagePath) {
      setSignedUrl(null);
      return;
    }
    getSignedFileUrl(imagePath).then((res) => {
      if (!active) return;
      setSignedUrl(res.ok && res.url ? res.url : null);
    });
    return () => {
      active = false;
    };
  }, [imagePath]);

  if (signedUrl) {
    return (
      <img
        src={signedUrl}
        alt={label}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        onError={() => setSignedUrl(null)}
        className="shrink-0 rounded-2xl object-cover select-none border border-slate-200/80 dark:border-slate-700"
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
      className="shrink-0 rounded-2xl overflow-hidden select-none"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill={`url(#${gradId})`} />

      {pattern === 0 && (
        <>
          <circle cx="20" cy="20" r="9.5" stroke="white" strokeOpacity="0.88" strokeWidth="2.6" />
          <path d="M26 11 L31 15" stroke="white" strokeOpacity="0.95" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}

      {pattern === 1 && (
        <>
          <rect x="11" y="11" width="18" height="18" rx="6" stroke="white" strokeOpacity="0.88" strokeWidth="2.5" />
          <circle cx="20" cy="20" r="3.2" fill="white" fillOpacity="0.92" />
        </>
      )}

      {pattern === 2 && (
        <>
          <path
            d="M12 24 C12 16, 28 16, 28 24"
            stroke="white"
            strokeOpacity="0.9"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="20" cy="14" r="3" fill="white" fillOpacity="0.92" />
        </>
      )}

      {pattern === 3 && (
        <>
          <path
            d="M13 26 L20 12 L27 26"
            stroke="white"
            strokeOpacity="0.9"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="26" r="2.6" fill="white" fillOpacity="0.92" />
        </>
      )}
    </svg>
  );
}
