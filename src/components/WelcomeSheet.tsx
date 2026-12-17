import { useEffect } from 'react';
import { Check, X } from 'lucide-react';
import { BreakLoopAppIcon } from './BreakLoopLogo';

interface WelcomeSheetProps {
  open: boolean;
  onClose: () => void;
}

export function WelcomeSheet({ open, onClose }: WelcomeSheetProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-[#111726] border-t sm:border border-slate-200/90 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 shadow-2xl transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-5 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <BreakLoopAppIcon finish="obsidian" size={56} animatedBreak />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close welcome dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-2xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5">
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Welcome to BreakLoop
          </p>
          <h2
            id="welcome-sheet-title"
            className="mt-1.5 font-display text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white"
          >
            Study with clear momentum.
          </h2>
          <p className="mt-2.5 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            A calm space built to replace passive cramming with focused, intentional recall.
          </p>
        </div>

        <div className="mt-6 space-y-3 border-t border-slate-100 dark:border-slate-800/90 pt-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
              <Check className="w-3.5 h-3.5" />
            </span>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Spot passive rereading before focus fades
            </p>
          </div>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
              <Check className="w-3.5 h-3.5" />
            </span>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Turn short sessions into lasting memory
            </p>
          </div>
        </div>

        <div className="mt-7">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl breakloop-gradient-bg text-white font-medium text-sm inline-flex items-center justify-center shadow-sm hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
