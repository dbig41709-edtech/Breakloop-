import { ChangeEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  FileSpreadsheet,
  HelpCircle,
  History,
  Loader2,
  Play,
  RefreshCcw,
  Search,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import {
  importQuestionsToSupabase,
  loadNeetQuestions,
  loadUserQuizAttempts,
  parseCsvText,
  saveQuizAttempt,
  validateAndParseQuestions,
} from '../services/questionBankService';
import type { NeetSubject } from '../types/community';
import type {
  NeetQuestionItem,
  QuestionValidationResult,
  QuizAttemptRecord,
} from '../types/questionBank';
import { ScreenHeader } from './ScreenHeader';

interface QuestionBankSectionProps {
  authUserId?: string;
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings: () => void;
}

export function QuestionBankSection({
  authUserId,
  showBack = false,
  onBack,
  onOpenSettings,
}: QuestionBankSectionProps) {
  const [subTab, setSubTab] = useState<'quiz' | 'import' | 'history'>('quiz');

  // Question Bank State
  const [questions, setQuestions] = useState<NeetQuestionItem[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [bankError, setBankError] = useState<string | null>(null);
  const [schemaPending, setSchemaPending] = useState(false);

  // Quiz State
  const [quizSubject, setQuizSubject] = useState<NeetSubject | 'All'>('All');
  const [activeQuiz, setActiveQuiz] = useState<NeetQuestionItem[] | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [quizFinished, setQuizFinished] = useState(false);
  const [savingAttempt, setSavingAttempt] = useState(false);

  // Import State
  const [previewQuestions, setPreviewQuestions] = useState<NeetQuestionItem[]>([]);
  const [validationResults, setValidationResults] = useState<QuestionValidationResult[]>([]);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importedTestFile, setImportedTestFile] = useState(false);

  // History State
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fetchQuestions = async () => {
    setLoadingQuestions(true);
    setBankError(null);
    const res = await loadNeetQuestions({
      subject: quizSubject !== 'All' ? quizSubject : undefined,
      limit: 100,
    });
    setLoadingQuestions(false);
    if (!res.ok) {
      if (res.schemaPending) {
        setSchemaPending(true);
        setBankError(res.error ?? 'Database tables are pending.');
      } else {
        setBankError(res.error ?? 'Failed to load questions.');
      }
      return;
    }
    setQuestions(res.data ?? []);
  };

  const fetchHistory = async () => {
    if (!authUserId) return;
    setLoadingHistory(true);
    const res = await loadUserQuizAttempts(authUserId);
    setLoadingHistory(false);
    if (res.ok && res.data) {
      setAttempts(res.data);
    }
  };

  useEffect(() => {
    void fetchQuestions();
  }, [quizSubject]);

  useEffect(() => {
    if (subTab === 'history' && authUserId) {
      void fetchHistory();
    }
  }, [subTab, authUserId]);

  const handleImportTestCsv = async () => {
    try {
      setImporting(true);
      setImportMessage(null);
      let res = await fetch('/assets/aistudio/animal_tissues_mcqs_c98f60fc.csv');
      if (!res.ok) {
        res = await fetch('/public/assets/aistudio/animal_tissues_mcqs_c98f60fc.csv');
      }
      if (!res.ok) {
        throw new Error('Could not load test CSV file from public assets.');
      }
      const text = await res.text();
      const rawRows = parseCsvText(text);
      const { validQuestions, validationResults: results } = validateAndParseQuestions(
        rawRows,
        'Biology',
        'Animal Tissues'
      );
      setPreviewQuestions(validQuestions);
      setValidationResults(results);
      setImporting(false);
      setImportedTestFile(true);
    } catch (err) {
      setImporting(false);
      setImportMessage(err instanceof Error ? err.message : 'Failed to import test CSV file.');
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text !== 'string') return;
      try {
        let rawRows: Array<Record<string, string>> = [];
        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(text) as Array<Record<string, string>>;
          rawRows = Array.isArray(parsed) ? parsed : [];
        } else {
          rawRows = parseCsvText(text);
        }
        const { validQuestions, validationResults: results } = validateAndParseQuestions(rawRows);
        setPreviewQuestions(validQuestions);
        setValidationResults(results);
        setImportMessage(null);
      } catch {
        setImportMessage('Failed to parse file. Ensure it is a valid CSV or JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const handleSavePreviewToSupabase = async () => {
    if (!authUserId) {
      setImportMessage('Please sign in to save questions to Supabase.');
      return;
    }
    if (previewQuestions.length === 0) {
      setImportMessage('No valid questions to save.');
      return;
    }

    setImporting(true);
    setImportMessage(null);
    const res = await importQuestionsToSupabase(authUserId, previewQuestions);
    setImporting(false);

    if (!res.ok) {
      if (res.schemaPending) {
        setSchemaPending(true);
        setImportMessage(res.error ?? 'Database migration required.');
      } else {
        setImportMessage(res.error ?? 'Failed to save questions.');
      }
      return;
    }

    setImportMessage(`Successfully imported ${res.data ?? previewQuestions.length} questions to Supabase!`);
    setPreviewQuestions([]);
    setValidationResults([]);
    void fetchQuestions();
    setSubTab('quiz');
  };

  const startQuiz = (customSet?: NeetQuestionItem[]) => {
    const pool = customSet && customSet.length > 0 ? customSet : questions;
    if (pool.length === 0) return;
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 10);
    setActiveQuiz(shuffled);
    setCurrentIndex(0);
    setSelectedOptions({});
    setQuizFinished(false);
  };

  const handleSelectOption = (questionId: string, optionIndex: number) => {
    if (selectedOptions[questionId] !== undefined || quizFinished) return;
    setSelectedOptions((prev) => ({ ...prev, [questionId]: optionIndex }));
  };

  const handleNextOrFinish = async () => {
    if (!activeQuiz) return;
    if (currentIndex < activeQuiz.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setQuizFinished(true);
      // Compute score and save attempt to Supabase
      if (authUserId) {
        setSavingAttempt(true);
        let correctCount = 0;
        const answersSnapshot = activeQuiz.map((q) => {
          const selected = selectedOptions[q.id] ?? -1;
          const isCorrect = selected === q.correctOption;
          if (isCorrect) correctCount++;
          return {
            questionId: q.id,
            selectedOption: selected,
            correct: isCorrect,
          };
        });
        const total = activeQuiz.length;
        const incorrect = total - correctCount;
        const pct = Number(((correctCount / Math.max(1, total)) * 100).toFixed(1));

        await saveQuizAttempt(authUserId, {
          sessionId: `sess-${Date.now().toString(36)}`,
          subject: quizSubject !== 'All' ? quizSubject : 'Mixed NEET',
          totalQuestions: total,
          correctCount,
          incorrectCount: incorrect,
          scorePercentage: pct,
          answersSnapshot,
        });
        setSavingAttempt(false);
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="NEET Question Bank & Quiz"
        subtitle="Interactive practice tests & CSV question imports"
        showBack={showBack}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        rightSlot={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('quiz')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                subTab === 'quiz'
                  ? 'breakloop-gradient-bg text-white shadow-sm'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:border-indigo-300'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Quiz Practice</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('import')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                subTab === 'import'
                  ? 'breakloop-gradient-bg text-white shadow-sm'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:border-indigo-300'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Import Center</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                subTab === 'history'
                  ? 'breakloop-gradient-bg text-white shadow-sm'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111726] text-slate-700 dark:text-slate-200 hover:border-indigo-300'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>History</span>
            </button>
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {schemaPending && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Database migration required</p>
                <p className="mt-0.5">
                  Run <code className="font-mono bg-amber-100 dark:bg-amber-900/60 px-1 py-0.5 rounded">supabase/migrations/20261215_neet_question_bank.sql</code> in your Supabase SQL Editor to enable persistent question bank tables.
                </p>
              </div>
            </div>
          )}

          {/* SUB-TAB 1: QUIZ PRACTICE */}
          {subTab === 'quiz' && (
            <div className="space-y-6">
              {!activeQuiz ? (
                <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-6">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-950 dark:text-white">
                      NEET Interactive Practice Quiz
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Test your preparation with structured questions loaded directly from Supabase.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                        Filter by Subject
                      </label>
                      <select
                        value={quizSubject}
                        onChange={(e) => setQuizSubject(e.target.value as NeetSubject | 'All')}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
                      >
                        <option value="All">All Subjects (Physics, Chemistry, Biology)</option>
                        <option value="Physics">Physics</option>
                        <option value="Chemistry">Chemistry</option>
                        <option value="Biology">Biology</option>
                      </select>
                    </div>

                    <div className="flex flex-col justify-end">
                      <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                        Available Questions in Bank: <span className="font-semibold text-slate-910 dark:text-white">{questions.length}</span>
                      </p>
                      <button
                        type="button"
                        disabled={loadingQuestions || questions.length === 0}
                        onClick={() => startQuiz()}
                        className="w-full min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
                      >
                        {loadingQuestions ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Play className="w-4 h-4 fill-current" />
                        )}
                        <span>Start Practice Quiz (10 Questions)</span>
                      </button>
                    </div>
                  </div>

                  {questions.length === 0 && !loadingQuestions && (
                    <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center space-y-3">
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        No questions found in Supabase yet. Import the test file to get started instantly!
                      </p>
                      <button
                        type="button"
                        onClick={() => setSubTab('import')}
                        className="min-h-[40px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>Go to Import Center &amp; Load 10 Test MCQs</span>
                      </button>
                    </div>
                  )}

                  {bankError && !schemaPending && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{bankError}</p>
                  )}
                </div>
              ) : !quizFinished ? (
                /* Active Quiz Session */
                <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-6">
                  {(() => {
                    const q = activeQuiz[currentIndex];
                    const selectedOpt = selectedOptions[q.id];
                    const hasAnswered = selectedOpt !== undefined;

                    return (
                      <>
                        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                            {q.subject} · {q.chapter}
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                            Question {currentIndex + 1} of {activeQuiz.length}
                          </span>
                        </div>

                        <div>
                          <h3 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-white leading-snug">
                            {q.questionText}
                          </h3>
                        </div>

                        <div className="space-y-3 pt-2">
                          {q.options.map((optText, optIdx) => {
                            const optionNumber = optIdx + 1;
                            const isSelected = selectedOpt === optionNumber;
                            const isCorrect = optionNumber === q.correctOption;

                            let optionStyle =
                              'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F1A] text-slate-800 dark:text-slate-200 hover:border-indigo-300';

                            if (hasAnswered) {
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
                                disabled={hasAnswered}
                                onClick={() => handleSelectOption(q.id, optionNumber)}
                                className={`w-full min-h-[48px] px-4 py-3 rounded-2xl border text-left text-sm flex items-center justify-between gap-3 transition-all cursor-pointer ${optionStyle}`}
                              >
                                <div className="flex items-center gap-3">
                                  <span className="w-7 h-7 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold inline-flex items-center justify-center shrink-0">
                                    {String.fromCharCode(65 + optIdx)}
                                  </span>
                                  <span>{optText}</span>
                                </div>
                                {hasAnswered && isCorrect && (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                )}
                                {hasAnswered && isSelected && !isCorrect && (
                                  <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {hasAnswered && (
                          <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/80 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 space-y-2 animate-fade-in">
                            <p className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                              Correct Answer: <span className="font-bold">{q.correctAnswer}</span>
                            </p>
                            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                              {q.explanation}
                            </p>
                          </div>
                        )}

                        <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setActiveQuiz(null)}
                            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            Quit Quiz
                          </button>
                          <button
                            type="button"
                            disabled={!hasAnswered}
                            onClick={() => void handleNextOrFinish()}
                            className="min-h-[44px] px-6 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
                          >
                            <span>{currentIndex === activeQuiz.length - 1 ? 'Finish Quiz' : 'Next Question'}</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : (
                /* Quiz Finished Summary Screen */
                <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-6 text-center">
                  <div className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
                      Quiz Completed!
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Your score has been successfully saved to Supabase.
                    </p>
                  </div>

                  {(() => {
                    const total = activeQuiz.length;
                    const correct = activeQuiz.filter(
                      (q) => selectedOptions[q.id] === q.correctOption
                    ).length;
                    const pct = Math.round((correct / total) * 100);

                    return (
                      <div className="grid grid-cols-3 gap-3 max-w-md mx-auto py-2">
                        <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-100 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Score</p>
                          <p className="font-display text-xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                            {pct}%
                          </p>
                        </div>
                        <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-100 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Correct</p>
                          <p className="font-display text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {correct} / {total}
                          </p>
                        </div>
                        <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-100 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Incorrect</p>
                          <p className="font-display text-xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                            {total - correct}
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
                    <button
                      type="button"
                      disabled={savingAttempt}
                      onClick={() => startQuiz()}
                      className="min-h-[44px] px-6 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm hover:opacity-95 cursor-pointer"
                    >
                      {savingAttempt && <Loader2 className="w-4 h-4 animate-spin" />}
                      <RefreshCcw className="w-4 h-4" />
                      <span>Practice Again</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveQuiz(null)}
                      className="min-h-[44px] px-6 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-300 cursor-pointer"
                    >
                      Back to Question Bank
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 2: QUESTION IMPORT CENTER */}
          {subTab === 'import' && (
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-950 dark:text-white">
                  Question File Import Center
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Import CSV, Excel, or JSON files. Validate structure and save structured questions to Supabase.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleImportTestCsv()}
                  className="min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                  <span>Import Test File (10 Animal Tissues MCQs)</span>
                </button>

                <label className="min-h-[44px] px-5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:border-indigo-300 transition-colors cursor-pointer">
                  <UploadCloud className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Upload Custom CSV / JSON</span>
                  <input
                    type="file"
                    accept=".csv,.json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {importMessage && (
                <div
                  role="status"
                  className={`rounded-2xl p-4 text-xs font-medium ${
                    importMessage.includes('Successfully')
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  {importMessage}
                </div>
              )}

              {previewQuestions.length > 0 && (
                <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-950 dark:text-white">
                      Validation Preview: <span className="text-emerald-600 dark:text-emerald-400">{previewQuestions.length} valid questions ready</span>
                    </p>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => void handleSavePreviewToSupabase()}
                      className="min-h-[42px] px-5 py-2 rounded-2xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-50"
                    >
                      {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save {previewQuestions.length} Questions to Supabase</span>
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
                    {previewQuestions.map((q, idx) => (
                      <div key={idx} className="p-3.5 space-y-1 text-xs">
                        <div className="flex items-center justify-between text-slate-400">
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                            {q.code || `Q${idx + 1}`} · {q.subject} ({q.chapter})
                          </span>
                          <span>Correct: Option {q.correctOption}</span>
                        </div>
                        <p className="font-medium text-slate-900 dark:text-white">
                          {q.questionText}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {validationResults.length > 0 && validationResults.some((r) => !r.valid) && (
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    Validation Warnings / Errors:
                  </p>
                  <div className="max-h-40 overflow-y-auto rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 p-3 space-y-1 text-[11px] text-rose-800 dark:text-rose-200">
                    {validationResults
                      .filter((r) => !r.valid)
                      .map((r, idx) => (
                        <p key={idx}>
                          Row {r.rowNumber}: {r.error}
                        </p>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 3: QUIZ ATTEMPT HISTORY */}
          {subTab === 'history' && (
            <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-950 dark:text-white">
                  Past Quiz Attempts &amp; Progress
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Securely loaded from your Supabase account history.
                </p>
              </div>

              {loadingHistory ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                </div>
              ) : attempts.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No quiz attempts recorded yet. Take a practice quiz to see your history here!
                </div>
              ) : (
                <div className="space-y-3">
                  {attempts.map((att) => (
                    <div
                      key={att.id}
                      className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F1A] p-4 flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-950 dark:text-white">
                          {att.subject ?? 'NEET Practice'} · {att.correctCount} / {att.totalQuestions} Correct
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {new Date(att.createdAt).toLocaleDateString()} at {new Date(att.createdAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-display text-lg font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {att.scorePercentage}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
