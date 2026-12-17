import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  RefreshCcw,
  XCircle,
} from 'lucide-react';
import { NEET_CHAPTERS } from '../data/neetCurriculum';
import { loadNeetQuestions, saveQuizAttempt } from '../services/questionBankService';
import { NeetSubject } from '../types/community';
import type { NeetQuestionItem } from '../types/questionBank';
import { ScreenHeader } from './ScreenHeader';

interface ChapterStudyScreenProps {
  chapterId: string;
  isRevised: boolean;
  authUserId?: string;
  onBack: () => void;
  onOpenSettings: () => void;
  onMarkRevised: (chapterId: string, minutes: number, subject: NeetSubject) => void;
}

export function ChapterStudyScreen({
  chapterId,
  isRevised,
  authUserId,
  onBack,
  onOpenSettings,
  onMarkRevised,
}: ChapterStudyScreenProps) {
  const chapter = NEET_CHAPTERS.find((c) => c.id === chapterId) ?? NEET_CHAPTERS[0];
  const [cardIndex, setCardIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [loggedNow, setLoggedNow] = useState(false);

  // Chapter-wise Questions state
  const [chapterQuestions, setChapterQuestions] = useState<NeetQuestionItem[]>([]);
  const [loadingChapterQs, setLoadingChapterQs] = useState(false);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [scoreSavedMessage, setScoreSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingChapterQs(true);
    loadNeetQuestions({ chapter: chapter.title }).then((res) => {
      if (!active) return;
      setLoadingChapterQs(false);
      if (res.ok && res.data) {
        setChapterQuestions(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [chapter.title]);

  const cards = chapter.flashcards;
  const activeCard = cards[cardIndex % cards.length];

  const handleNextCard = () => {
    setShowAnswer(false);
    setCardIndex((prev) => (prev + 1) % cards.length);
  };

  const handlePrevCard = () => {
    setShowAnswer(false);
    setCardIndex((prev) => (prev - 1 + cards.length) % cards.length);
  };

  const handleCompleteRevision = () => {
    onMarkRevised(chapter.id, chapter.estimatedMinutes, chapter.subject);
    setLoggedNow(true);
  };

  const handleSelectOption = (questionId: string, optIdx: number) => {
    if (quizSubmitted) return;
    setSelectedOptions((prev) => ({ ...prev, [questionId]: optIdx }));
  };

  const handleSubmitChapterQuiz = async () => {
    if (chapterQuestions.length === 0) return;
    setQuizSubmitted(true);

    if (authUserId) {
      setSavingAttempt(true);
      let correctCount = 0;
      const answersSnapshot = chapterQuestions.map((q) => {
        const selected = selectedOptions[q.id] ?? -1;
        const isCorrect = selected === q.correctOption;
        if (isCorrect) correctCount++;
        return {
          questionId: q.id,
          selectedOption: selected,
          correct: isCorrect,
        };
      });
      const total = chapterQuestions.length;
      const incorrect = total - correctCount;
      const pct = Number(((correctCount / Math.max(1, total)) * 100).toFixed(1));

      const res = await saveQuizAttempt(authUserId, {
        sessionId: `chap-${chapter.id}-${Date.now().toString(36)}`,
        subject: chapter.subject,
        chapter: chapter.title,
        totalQuestions: total,
        correctCount,
        incorrectCount: incorrect,
        scorePercentage: pct,
        answersSnapshot,
      });
      setSavingAttempt(false);
      if (res.ok) {
        setScoreSavedMessage(`Attempt saved: ${correctCount}/${total} (${pct}%) correctly answered.`);
      }
    }
  };

  const handleRetryQuiz = () => {
    setSelectedOptions({});
    setQuizSubmitted(false);
    setScoreSavedMessage(null);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title={chapter.title}
        subtitle={`${chapter.subject} · ${chapter.ncertUnit}`}
        showBack
        onBack={onBack}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Interactive Active Recall Flashcard */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                Active Recall Flashcard
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {cardIndex + 1} / {cards.length}
              </span>
            </div>

            <h2 className="mt-4 font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white leading-snug">
              {activeCard.prompt}
            </h2>

            <div className="mt-6 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-5 min-h-[104px] flex flex-col justify-center">
              {showAnswer ? (
                <p className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
                  {activeCard.answer}
                </p>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Try recalling the NCERT rule in your head first, then reveal to check.
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowAnswer((prev) => !prev)}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium inline-flex items-center gap-2 hover:opacity-95 transition-opacity cursor-pointer"
              >
                {showAnswer ? (
                  <>
                    <EyeOff className="w-4 h-4" />
                    <span>Hide Answer</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" />
                    <span>Reveal Answer</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrevCard}
                  aria-label="Previous flashcard"
                  className="min-h-[44px] min-w-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextCard}
                  aria-label="Next flashcard"
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>

          {/* Chapter-wise Question Bank & Practice Test */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                  <HelpCircle className="w-4 h-4" />
                  <span>Shared Chapter Question Bank</span>
                </div>
                <h3 className="mt-1 font-display text-xl font-bold text-slate-950 dark:text-white">
                  {chapter.title} Practice MCQs
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {chapterQuestions.length} Questions Loaded
              </span>
            </div>

            {loadingChapterQs ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              </div>
            ) : chapterQuestions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center space-y-2">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No published questions are available for this chapter yet. Check the Question Bank tab to practice published MCQs.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {chapterQuestions.map((q, qIdx) => {
                  const selectedOpt = selectedOptions[q.id];
                  const hasAnswered = selectedOpt !== undefined;

                  return (
                    <div
                      key={q.id}
                      className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0F1A] p-5 space-y-4"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        <span>
                          Q{qIdx + 1} {q.code ? `· ${q.code}` : ''}
                        </span>
                        <span className="text-slate-400 uppercase text-[10px] tracking-wider">
                          {q.difficulty}
                        </span>
                      </div>

                      <p className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                        {q.questionText}
                      </p>

                      <div className="space-y-2 pt-1">
                        {q.options.map((optText, optIdx) => {
                          const optionNumber = optIdx + 1;
                          const isSelected = selectedOpt === optionNumber;
                          const isCorrect = optionNumber === q.correctOption;

                          let optionStyle =
                            'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-slate-800 dark:text-slate-200 hover:border-indigo-300';

                          if (quizSubmitted) {
                            if (isCorrect) {
                              optionStyle =
                                'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold';
                            } else if (isSelected && !isCorrect) {
                              optionStyle =
                                'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 font-semibold';
                            }
                          } else if (isSelected) {
                            optionStyle =
                              'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-950 dark:text-white font-medium';
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              disabled={quizSubmitted}
                              onClick={() => handleSelectOption(q.id, optionNumber)}
                              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm flex items-center justify-between gap-3 transition-all cursor-pointer ${optionStyle}`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                                  {String.fromCharCode(65 + optIdx)}
                                </span>
                                <span>{optText}</span>
                              </div>
                              {quizSubmitted && isCorrect && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                              {quizSubmitted && isSelected && !isCorrect && (
                                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {quizSubmitted && (
                        <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/80 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5 space-y-1.5 animate-fade-in text-xs">
                          <p className="font-semibold text-indigo-950 dark:text-indigo-200">
                            Correct Answer: <span className="font-bold">{q.correctAnswer}</span>
                          </p>
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                            {q.explanation}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}

                {scoreSavedMessage && (
                  <div
                    role="status"
                    className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{scoreSavedMessage}</span>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-3">
                  {!quizSubmitted ? (
                    <button
                      type="button"
                      disabled={savingAttempt}
                      onClick={() => void handleSubmitChapterQuiz()}
                      className="min-h-[44px] px-6 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-50"
                    >
                      {savingAttempt && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Submit Answers &amp; View Solutions</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRetryQuiz}
                      className="min-h-[44px] px-6 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-300 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCcw className="w-4 h-4" />
                      <span>Retry Quiz</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Key NCERT Takeaways */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
            <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
              High-Yield NCERT Takeaways
            </h3>
            <ol className="mt-4 space-y-3 divide-y divide-slate-100 dark:divide-slate-800/80">
              {chapter.keyTakeaways.map((point, idx) => (
                <li
                  key={point}
                  className="pt-3 first:pt-0 flex items-start gap-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
                >
                  <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums">
                    0{idx + 1}.
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ol>

            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Logging adds {chapter.estimatedMinutes} min to today&apos;s study hours
              </span>
              <button
                type="button"
                onClick={handleCompleteRevision}
                disabled={loggedNow}
                className={`min-h-[46px] px-6 py-2.5 rounded-2xl text-sm font-medium inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                  isRevised || loggedNow
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                    : 'bg-slate-950 dark:bg-white text-white dark:text-slate-950 hover:opacity-90'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>
                  {loggedNow
                    ? 'Revision Logged!'
                    : isRevised
                      ? 'Revised · Log Another Pass'
                      : `Complete Revision (+${chapter.estimatedMinutes}m)`}
                </span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
