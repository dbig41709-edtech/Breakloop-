import { useId } from 'react';

export interface BreakLoopMarkProps {
  size?: number;
  variant?: 'gradient' | 'mono-dark' | 'mono-light';
  showGrid?: boolean;
  animatedBreak?: boolean;
  className?: string;
}

/**
 * BreakLoop signature broken-loop symbol.
 * Built on a 64x64 coordinate grid using two equal-radius (r=18) arcs:
 * a 270-degree anchor loop and a 45-degree displaced breakaway arc.
 */
export function BreakLoopMark({
  size = 40,
  variant = 'gradient',
  showGrid = false,
  animatedBreak = false,
  className = '',
}: BreakLoopMarkProps) {
  const uid = useId().replace(/:/g, '');
  const mainGradId = `bl-main-${uid}`;
  const breakGradId = `bl-break-${uid}`;

  const mainStroke =
    variant === 'gradient'
      ? `url(#${mainGradId})`
      : variant === 'mono-dark'
        ? '#0F172A'
        : '#FFFFFF';

  const breakStroke =
    variant === 'gradient'
      ? `url(#${breakGradId})`
      : variant === 'mono-dark'
        ? '#0F172A'
        : '#FFFFFF';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`select-none overflow-visible ${className}`}
      aria-label="BreakLoop broken-loop symbol"
      role="img"
    >
      <defs>
        <linearGradient
          id={mainGradId}
          x1="10"
          y1="52"
          x2="48"
          y2="16"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="55%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient
          id={breakGradId}
          x1="36"
          y1="10"
          x2="56"
          y2="32"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>

      {showGrid && (
        <g opacity="0.24" stroke="#6366F1" strokeWidth="0.6">
          <rect x="6" y="6" width="52" height="52" rx="12" strokeDasharray="2 2" />
          <circle cx="29" cy="35" r="18" strokeDasharray="2 2" />
          <circle cx="35.5" cy="28.5" r="18" strokeDasharray="2 2" />
          <line x1="29" y1="35" x2="48" y2="16" strokeDasharray="2 2" />
        </g>
      )}

      {/* Primary 270-degree anchor loop */}
      <path
        d="M 46.73 38.13 A 18 18 0 1 1 32.12 17.27"
        stroke={mainStroke}
        strokeWidth="7.5"
        strokeLinecap="round"
      />

      {/* Displaced 45-degree breakaway arc */}
      <g
        style={{
          transform: animatedBreak ? 'translate(3px, -3px)' : 'translate(0px, 0px)',
          transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <path
          d="M 39.24 10.89 A 18 18 0 0 1 53.32 31.01"
          stroke={breakStroke}
          strokeWidth="7.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export interface BreakLoopWordmarkProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'light' | 'dark';
  animatedBreak?: boolean;
  className?: string;
}

export function BreakLoopWordmark({
  size = 'md',
  variant = 'default',
  animatedBreak = false,
  className = '',
}: BreakLoopWordmarkProps) {
  const iconSize = size === 'sm' ? 28 : size === 'lg' ? 42 : 32;
  const textSize =
    size === 'sm'
      ? 'text-lg'
      : size === 'lg'
        ? 'text-2xl sm:text-3xl'
        : 'text-xl';

  const textColor =
    variant === 'light'
      ? 'text-white'
      : variant === 'dark'
        ? 'text-slate-950'
        : 'text-slate-950 dark:text-white';

  const loopAccent =
    variant === 'light'
      ? 'text-indigo-300'
      : 'breakloop-gradient-text';

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <BreakLoopMark
        size={iconSize}
        variant={variant === 'light' ? 'mono-light' : 'gradient'}
        animatedBreak={animatedBreak}
      />
      <span className={`font-display font-bold tracking-[-0.03em] leading-none ${textSize} ${textColor}`}>
        Break<span className={loopAccent}>Loop</span>
      </span>
    </span>
  );
}

export interface BreakLoopAppIconProps {
  finish?: 'obsidian' | 'alabaster' | 'prism';
  size?: number;
  animatedBreak?: boolean;
  className?: string;
}

export function BreakLoopAppIcon({
  finish = 'obsidian',
  size = 76,
  animatedBreak = false,
  className = '',
}: BreakLoopAppIconProps) {
  const radius = Math.round(size * 0.24);
  const markSize = Math.round(size * 0.62);

  const containerStyle =
    finish === 'obsidian'
      ? 'bg-[#0B0F1A] border border-white/10 shadow-[0_14px_30px_-10px_rgba(37,99,235,0.35)]'
      : finish === 'alabaster'
        ? 'bg-white border border-slate-200/90 shadow-[0_14px_30px_-12px_rgba(15,23,42,0.12)]'
        : 'breakloop-gradient-bg border border-white/20 shadow-[0_16px_34px_-10px_rgba(79,70,229,0.45)]';

  return (
    <div
      style={{ width: size, height: size, borderRadius: radius }}
      className={`inline-flex items-center justify-center shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${containerStyle} ${className}`}
    >
      <BreakLoopMark
        size={markSize}
        variant={finish === 'prism' ? 'mono-light' : 'gradient'}
        animatedBreak={animatedBreak}
      />
    </div>
  );
}
