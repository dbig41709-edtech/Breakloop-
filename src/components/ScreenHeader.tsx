import { ReactNode } from 'react';
import { ArrowLeft, Settings } from 'lucide-react';
import { BreakLoopWordmark } from './BreakLoopLogo';

interface ScreenHeaderProps {
  title?: string;
  subtitle?: string;
  showWordmark?: boolean;
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings?: () => void;
  settingsActive?: boolean;
  rightSlot?: ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  showWordmark = false,
  showBack = false,
  onBack,
  onOpenSettings,
  settingsActive = false,
  rightSlot,
}: ScreenHeaderProps) {
  return (
    <header className="flex-none z-20 bg-[#F8FAFC]/90 dark:bg-[#0B0F1A]/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/80">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 h-12 sm:h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {showBack && onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back to previous screen"
              className="min-h-[40px] min-w-[40px] -ml-1.5 inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          {showWordmark ? (
            <BreakLoopWordmark size="sm" animatedBreak />
          ) : (
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold tracking-[-0.02em] text-slate-950 dark:text-white truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rightSlot}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open Settings"
              aria-pressed={settingsActive}
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
                settingsActive
                  ? 'border-indigo-400 bg-indigo-50/90 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700'
              }`}
            >
              <Settings className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
