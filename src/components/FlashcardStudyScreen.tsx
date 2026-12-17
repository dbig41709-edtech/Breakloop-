import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { NEET_FLASHCARD_DECKS } from '../data/neetFlashcards';
import {
  CardStatus,
  FlashcardProgressMap,
  NeetFlashcard,
} from '../types/flashcards';
import { ScreenHeader } from './ScreenHeader';

interface FlashcardStudyScreenProps {
  deckId: string;
  mode: 'deck' | 'revision';
  progressMap: FlashcardProgressMap;
  onBack: () => void;
  onOpenSettings: () => void;
  onSetCardStatus: (cardId: string, status: CardStatus) => void;
}

export function FlashcardStudyScreen({
  deckId,
  mode,
  progressMap,
  onBack,
  onOpenSettings,
  onSetCardStatus,
}: FlashcardStudyScreenProps) {
  const deck = useMemo(
    () => NEET_FLASHCARD_DECKS.find((d) => d.id === deckId) ?? NEET_FLASHCARD_DECKS[0],
    [deckId]
  );

  // Snapshot initial revision queue when entering revision mode so marking a card Known doesn't shift indices abruptly mid-session
  const [revisionSnapshotIds] = useState<string[]>(() => {
    if (mode !== 'revision') return [];
    return NEET_FLASHCARD_DECKS.flatMap((d) => d.cards)
      .filter((c) => progressMap[c.id] === 'revision')
      .map((c) => c.id);
  });

  const cards: NeetFlashcard[] = useMemo(() => {
    if (mode === 'revision') {
      const all = NEET_FLASHCARD_DECKS.flatMap((d) => d.cards);
      return all.filter((c) => revisionSnapshotIds.includes(c.id));
    }
    return deck.cards;
  }, [mode, deck, revisionSnapshotIds]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);

  const safeIndex = Math.min(currentIndex, Math.max(0, cards.length - 1));
  const currentCard = cards[safeIndex];

  const knownInSession = cards.filter((c) => progressMap[c.id] === 'known').length;
  const revisionInSession = cards.filter((c) => progressMap[c.id] === 'revision').length;
  const completionPct =
    cards.length > 0 ? Math.round((knownInSession / cards.length) * 100) : 0;

  const goPrev = () => {
    if (cards.length === 0) return;
    setSessionDone(false);
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev - 1 + cards.length) % cards.length);
  };

  const goNext = () => {
    if (cards.length === 0) return;
    setSessionDone(false);
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev + 1) % cards.length);
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  const handleRateCard = (status: 'known' | 'revision') => {
    if (!currentCard) return;
    onSetCardStatus(currentCard.id, status);
    window.setTimeout(() => {
      setIsFlipped(false);
      if (safeIndex >= cards.length - 1) {
        setSessionDone(true);
      } else {
        setCurrentIndex((prev) => prev + 1);
      }
    }, 180);
  };

  const headerTitle = mode === 'revision' ? 'Revision Queue' : deck.chapter;
  const headerSubtitle =
    mode === 'revision'
      ? `${cards.length} difficult cards across NEET subjects`
      : `${deck.subject} · ${deck.ncertUnit}`;

  if (cards.length === 0) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <ScreenHeader
          title={headerTitle}
          subtitle={headerSubtitle}
          showBack
          onBack={onBack}
          onOpenSettings={onOpenSettings}
        />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <p className="font-display text-xl font-bold text-slate-950 dark:text-white">
            No difficult cards in your revision queue.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-5 min-h-[46px] px-6 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium cursor-pointer"
          >
            Back to Flashcards
          </button>
        </div>
      </div>
    );
  }

  const currentStatus: CardStatus = progressMap[currentCard.id] ?? 'unseen';

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title={headerTitle}
        subtitle={headerSubtitle}
        showBack
        onBack={onBack}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Minimal Progress Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium tabular-nums">
              <span className="text-slate-600 dark:text-slate-300">
                Card {safeIndex + 1} of {cards.length}
              </span>
              <span className="text-indigo-600 dark:text-indigo-400">
                {completionPct}% known ({knownInSession}/{cards.length})
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${Math.round(((safeIndex + 1) / cards.length) * 100)}%` }}
                className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
              />
            </div>
          </div>

          {sessionDone ? (
            /* Session Completion Card */
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-8 sm:p-10 text-center space-y-5">
              <div className="w-12 h-12 rounded-2xl breakloop-gradient-bg text-white inline-flex items-center justify-center mx-auto">
                <Check className="w-6 h-6" />
              </div>

              <div>
                <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
                  {mode === 'revision' ? 'Revision pass complete.' : 'Deck pass complete.'}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                  {knownInSession} marked Know · {revisionInSession} marked Need Revision
                </p>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentIndex(0);
                    setIsFlipped(false);
                    setSessionDone(false);
                  }}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer"
                >
                  Practice Again
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  Back to Decks
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Interactive 3D Tap-to-Flip Flashcard */}
              <div style={{ perspective: '1200px' }}>
                <button
                  type="button"
                  onClick={() => setIsFlipped((prev) => !prev)}
                  aria-label={
                    isFlipped
                      ? 'Flashcard showing answer. Tap to flip to question.'
                      : 'Flashcard showing question. Tap to flip to answer.'
                  }
                  style={{
                    transformStyle: 'preserve-3d',
                    transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                    transition: 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                  className="relative w-full min-h-[300px] sm:min-h-[340px] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-3xl"
                >
                  {/* Front Face (Question) */}
                  <div
                    style={{ backfaceVisibility: 'hidden' }}
                    className="absolute inset-0 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/90 dark:border-slate-800 shadow-[0_20px_45px_-20px_rgba(15,23,42,0.12)] p-6 sm:p-9 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span className="text-indigo-600 dark:text-indigo-400">
                          {currentCard.subject}
                        </span>{' '}
                        · {currentCard.topic}
                      </span>

                      {currentStatus === 'known' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                          <Check className="w-3.5 h-3.5" />
                          <span>Known</span>
                        </span>
                      )}
                      {currentStatus === 'revision' && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Need Revision</span>
                        </span>
                      )}
                    </div>

                    <div className="my-6">
                      <p className="text-xs font-medium text-slate-400 dark:text-slate-500 mb-2">
                        Question
                      </p>
                      <h2 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white leading-snug text-balance">
                        {currentCard.question}
                      </h2>
                    </div>

                    <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      Tap card to reveal answer
                    </p>
                  </div>

                  {/* Back Face (Answer) */}
                  <div
                    style={{
                      backfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                    }}
                    className="absolute inset-0 rounded-3xl bg-white dark:bg-[#111726] border border-indigo-300/80 dark:border-indigo-700/70 shadow-[0_20px_45px_-20px_rgba(79,70,229,0.2)] p-6 sm:p-9 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        Answer · {currentCard.topic}
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        {currentCard.chapter}
                      </span>
                    </div>

                    <div className="my-4 space-y-4">
                      <p className="text-base sm:text-lg leading-relaxed font-medium text-slate-900 dark:text-white">
                        {currentCard.answer}
                      </p>

                      {currentCard.tip && (
                        <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 px-4 py-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                            Key tip:{' '}
                          </span>
                          {currentCard.tip}
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tap card to flip back to question
                    </p>
                  </div>
                </button>
              </div>

              {/* Know vs Need Revision Rating Controls */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={currentStatus === 'revision'}
                  onClick={() => handleRateCard('revision')}
                  className={`min-h-[50px] px-4 py-3 rounded-2xl border font-medium text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                    currentStatus === 'revision'
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:border-amber-300 dark:hover:border-amber-700'
                  }`}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Need Revision</span>
                </button>

                <button
                  type="button"
                  aria-pressed={currentStatus === 'known'}
                  onClick={() => handleRateCard('known')}
                  className={`min-h-[50px] px-4 py-3 rounded-2xl font-medium text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                    currentStatus === 'known'
                      ? 'breakloop-gradient-bg text-white shadow-[0_14px_30px_-10px_rgba(79,70,229,0.45)]'
                      : 'bg-slate-950 dark:bg-white text-white dark:text-slate-950 hover:opacity-90'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>Know</span>
                </button>
              </div>

              {/* Previous & Next Navigation */}
              <div className="flex items-center justify-between gap-4 pt-1">
                <button
                  type="button"
                  onClick={goPrev}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>

                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {safeIndex + 1} / {cards.length}
                </span>

                <button
                  type="button"
                  onClick={goNext}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
