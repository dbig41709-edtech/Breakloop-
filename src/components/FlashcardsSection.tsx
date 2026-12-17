import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Layers,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import { NEET_FLASHCARD_DECKS } from '../data/neetFlashcards';
import {
  CardStatus,
  FlashcardProgressMap,
  FlashcardSubject,
  NeetFlashcard,
} from '../types/flashcards';
import { ScreenHeader } from './ScreenHeader';

interface FlashcardsSectionProps {
  progressMap: FlashcardProgressMap;
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings: () => void;
  onOpenDeck: (deckId: string) => void;
  onStartRevisionSession: () => void;
  onSetCardStatus: (cardId: string, status: CardStatus) => void;
}

const SUBJECT_FILTERS: Array<'All' | FlashcardSubject> = [
  'All',
  'Physics',
  'Chemistry',
  'Biology',
];

export function FlashcardsSection({
  progressMap,
  showBack = false,
  onBack,
  onOpenSettings,
  onOpenDeck,
  onStartRevisionSession,
  onSetCardStatus,
}: FlashcardsSectionProps) {
  const [activeTab, setActiveTab] = useState<'browse' | 'revision'>('browse');
  const [subjectFilter, setSubjectFilter] = useState<'All' | FlashcardSubject>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const allCards = useMemo(
    () => NEET_FLASHCARD_DECKS.flatMap((deck) => deck.cards),
    []
  );

  const knownCount = useMemo(
    () => allCards.filter((card) => progressMap[card.id] === 'known').length,
    [allCards, progressMap]
  );

  const revisionCards: NeetFlashcard[] = useMemo(
    () => allCards.filter((card) => progressMap[card.id] === 'revision'),
    [allCards, progressMap]
  );

  const overallPct =
    allCards.length > 0 ? Math.round((knownCount / allCards.length) * 100) : 0;

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return NEET_FLASHCARD_DECKS.filter(
      (deck) => subjectFilter === 'All' || deck.subject === subjectFilter
    ).filter((deck) => {
      if (!q) return true;
      return (
        deck.chapter.toLowerCase().includes(q) ||
        deck.topic.toLowerCase().includes(q) ||
        deck.subject.toLowerCase().includes(q) ||
        deck.cards.some((c) => c.topic.toLowerCase().includes(q))
      );
    });
  }, [subjectFilter, searchQuery]);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="Flashcards"
        subtitle="NEET active recall by chapter & topic"
        showBack={showBack}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Overall Mastery Progress Card */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex-1">
              <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                <Layers className="w-4 h-4" />
                <span>Flashcard Mastery</span>
              </div>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="font-display text-3xl sm:text-4xl font-extrabold tabular-nums text-slate-950 dark:text-white">
                  {overallPct}%
                </span>
                <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                  {knownCount} of {allCards.length} cards known · {revisionCards.length} need revision
                </span>
              </div>

              <div className="mt-4 max-w-md h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${overallPct}%` }}
                  className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                />
              </div>
            </div>

            {revisionCards.length > 0 && (
              <button
                type="button"
                onClick={onStartRevisionSession}
                className="min-h-[48px] px-6 py-3 rounded-2xl breakloop-gradient-bg text-white font-medium text-sm inline-flex items-center justify-center gap-2 shadow-[0_14px_30px_-10px_rgba(79,70,229,0.45)] hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Revise Difficult ({revisionCards.length})</span>
              </button>
            )}
          </section>

          {/* Browse vs Difficult Revision Switcher */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Flashcard sections"
              className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'browse'}
                onClick={() => setActiveTab('browse')}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                  activeTab === 'browse'
                    ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Browse Decks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'revision'}
                onClick={() => setActiveTab('revision')}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap tabular-nums ${
                  activeTab === 'revision'
                    ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Need Revision ({revisionCards.length})
              </button>
            </div>

            {activeTab === 'browse' && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div
                  role="tablist"
                  aria-label="Filter decks by NEET subject"
                  className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto"
                >
                  {SUBJECT_FILTERS.map((subj) => (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setSubjectFilter(subj)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        subjectFilter === subj
                          ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      {subj}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1 sm:w-60">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search chapter or topic..."
                    aria-label="Search flashcard chapters or topics"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-2xl bg-white dark:bg-[#111726] border border-slate-200/90 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>
              </div>
            )}
          </section>

          {/* View 1: Browse Chapter & Topic Decks */}
          {activeTab === 'browse' ? (
            filteredDecks.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-8 sm:p-10 text-center">
                <p className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  No flashcard decks match your search.
                </p>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Try clearing your search or selecting another NEET subject.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubjectFilter('All');
                    setSearchQuery('');
                  }}
                  className="mt-5 min-h-[44px] px-5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredDecks.map((deck) => {
                  const deckKnown = deck.cards.filter(
                    (c) => progressMap[c.id] === 'known'
                  ).length;
                  const deckRevision = deck.cards.filter(
                    (c) => progressMap[c.id] === 'revision'
                  ).length;
                  const pct = Math.round((deckKnown / deck.cards.length) * 100);
                  const topicsList = Array.from(new Set(deck.cards.map((c) => c.topic)));

                  return (
                    <button
                      key={deck.id}
                      type="button"
                      onClick={() => onOpenDeck(deck.id)}
                      className="group text-left rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-indigo-600 dark:text-indigo-400">
                              {deck.subject}
                            </span>{' '}
                            · {deck.ncertUnit} · {deck.cards.length} cards
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors shrink-0" />
                        </div>

                        <h2 className="mt-2.5 font-display text-lg font-bold text-slate-950 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                          {deck.chapter}
                        </h2>

                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                          Topics: {topicsList.join(' · ')}
                        </p>
                      </div>

                      <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-slate-600 dark:text-slate-300 font-medium">
                            {deckKnown}/{deck.cards.length} known ({pct}%)
                          </span>
                          {deckRevision > 0 ? (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                              <AlertCircle className="w-3.5 h-3.5" />
                              <span>{deckRevision} need revision</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">
                              <Play className="w-3 h-3" />
                              <span>Study deck</span>
                            </span>
                          )}
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            /* View 2: Difficult Cards Revision Queue */
            <div className="space-y-4">
              {revisionCards.length === 0 ? (
                <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-8 sm:p-10 text-center">
                  <p className="font-display text-lg font-bold text-slate-950 dark:text-white">
                    No cards waiting for revision.
                  </p>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                    While flipping through Physics, Chemistry, or Biology decks, tap &ldquo;Need Revision&rdquo; on tricky concepts to collect them here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('browse')}
                    className="mt-5 min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    Browse Decks
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Focused queue of cards marked <span className="font-medium">Need Revision</span>
                    </p>
                    <button
                      type="button"
                      onClick={onStartRevisionSession}
                      className="min-h-[42px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Revision Deck</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {revisionCards.map((card) => (
                      <div
                        key={card.id}
                        className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-indigo-600 dark:text-indigo-400">
                              {card.subject}
                            </span>{' '}
                            · {card.chapter} · {card.topic}
                          </p>
                          <p className="mt-1.5 font-display text-base font-bold text-slate-950 dark:text-white">
                            {card.question}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSetCardStatus(card.id, 'known')}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-400 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>Mark Known</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenDeck(card.deckId)}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Open Deck
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
