import { FormEvent, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { NEET_SYLLABUS_CATALOG } from '../../data/neetPlannerSyllabus';
import type {
  PlannerSetupProfile,
  PlannerSubject,
  StudyPreferenceMode,
} from '../../types/planner';
import { sanitizePlainText } from '../../utils/sanitize';

interface PlannerOnboardingModalProps {
  initialSetup: PlannerSetupProfile;
  isFirstRun: boolean;
  onSave: (next: PlannerSetupProfile, generateInitialPlan: boolean) => void;
  onClose?: () => void;
}

const SUBJECTS: PlannerSubject[] = ['Physics', 'Chemistry', 'Biology'];

export function PlannerOnboardingModal({
  initialSetup,
  isFirstRun,
  onSave,
  onClose,
}: PlannerOnboardingModalProps) {
  const [form, setForm] = useState<PlannerSetupProfile>(initialSetup);
  const [showAdvanced, setShowAdvanced] = useState(!isFirstRun);

  const toggleWeakSubject = (subj: PlannerSubject) => {
    setForm((prev) => ({
      ...prev,
      weakSubjects: prev.weakSubjects.includes(subj)
        ? prev.weakSubjects.filter((s) => s !== subj)
        : [...prev.weakSubjects, subj],
    }));
  };

  const toggleChapterInList = (
    listKey: 'completedChapterIds' | 'difficultChapterIds',
    chapterId: string
  ) => {
    setForm((prev) => {
      const current = prev[listKey];
      const exists = current.includes(chapterId);
      const updated = exists
        ? current.filter((id) => id !== chapterId)
        : [...current, chapterId];

      if (listKey === 'completedChapterIds') {
        const pct = Math.round((updated.length / NEET_SYLLABUS_CATALOG.length) * 100);
        return { ...prev, completedChapterIds: updated, syllabusCompletionPct: pct };
      }
      return { ...prev, [listKey]: updated };
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(
      {
        ...form,
        coachingTiming: sanitizePlainText(form.coachingTiming, 80),
        onboardingCompleted: true,
      },
      isFirstRun
    );
  };

  return (
    <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
            <SlidersHorizontal className="w-4 h-4" />
            <span>{isFirstRun ? 'Quick Setup · NEET Planner' : 'Planner Personalization'}</span>
          </div>
          <h2 className="mt-1.5 font-display text-xl sm:text-2xl font-bold text-slate-950 dark:text-white text-balance">
            {isFirstRun
              ? 'Personalize your NEET AI Study Planner'
              : 'Update your study schedule & preferences'}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Start with the essentials below—you can refine chapters, timings, and goals anytime.
          </p>
        </div>

        {!isFirstRun && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close personalization"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        {/* Core Quick-Start Fields (Not Forced to Fill Everything) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label
              htmlFor="planner-exam"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Target Exam
            </label>
            <input
              id="planner-exam"
              type="text"
              value={form.targetExam}
              readOnly
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="planner-exam-date"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Target Exam Date
            </label>
            <input
              id="planner-exam-date"
              type="date"
              value={form.targetExamDate}
              onChange={(e) => setForm({ ...form, targetExamDate: e.target.value })}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
            />
          </div>

          <div>
            <label
              htmlFor="planner-daily-hours"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Daily Study Hours
            </label>
            <input
              id="planner-daily-hours"
              type="number"
              min={1}
              max={15}
              step={0.5}
              value={form.dailyHours}
              onChange={(e) =>
                setForm({
                  ...form,
                  dailyHours: Math.max(1, Math.min(15, Number(e.target.value) || 4)),
                })
              }
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
            />
          </div>

          <div>
            <label
              htmlFor="planner-preference"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Study Preference
            </label>
            <select
              id="planner-preference"
              value={form.studyPreference}
              onChange={(e) =>
                setForm({ ...form, studyPreference: e.target.value as StudyPreferenceMode })
              }
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
            >
              <option value="Balanced">Balanced</option>
              <option value="Intensive">Intensive</option>
              <option value="Flexible">Flexible</option>
            </select>
          </div>
        </div>

        {/* Weak Subjects Quick Selector */}
        <div>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
            Weak Subjects (Optional — prioritized in weekly &amp; monthly plans)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {SUBJECTS.map((subj) => {
              const selected = form.weakSubjects.includes(subj);
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => toggleWeakSubject(subj)}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    selected
                      ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5" />}
                  <span>{subj}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Progressive Disclosure for Detailed Personalization */}
        <div className="border-t border-slate-100 dark:border-slate-800/80 pt-4">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            aria-expanded={showAdvanced}
            className="min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
          >
            <span>
              {showAdvanced
                ? 'Hide detailed timings & chapter setup'
                : 'Add coaching timings, backlog, and chapter details (Optional)'}
            </span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
            />
          </button>

          {showAdvanced && (
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="planner-coaching"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    School / Coaching Timings
                  </label>
                  <input
                    id="planner-coaching"
                    type="text"
                    maxLength={80}
                    value={form.coachingTiming}
                    onChange={(e) => setForm({ ...form, coachingTiming: e.target.value })}
                    placeholder="e.g. Morning 8:00 AM – 1:00 PM"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-wake"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Wake-up Time
                  </label>
                  <input
                    id="planner-wake"
                    type="time"
                    value={form.wakeTime}
                    onChange={(e) => setForm({ ...form, wakeTime: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-sleep"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Sleep Time
                  </label>
                  <input
                    id="planner-sleep"
                    type="time"
                    value={form.sleepTime}
                    onChange={(e) => setForm({ ...form, sleepTime: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-syllabus-pct"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Current Syllabus Completed (%)
                  </label>
                  <input
                    id="planner-syllabus-pct"
                    type="number"
                    min={0}
                    max={100}
                    value={form.syllabusCompletionPct}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        syllabusCompletionPct: Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0)
                        ),
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-backlog-count"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Current Lecture Backlog
                  </label>
                  <input
                    id="planner-backlog-count"
                    type="number"
                    min={0}
                    max={200}
                    value={form.lectureBacklogCount}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        lectureBacklogCount: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-session-len"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Preferred Study Session
                  </label>
                  <select
                    id="planner-session-len"
                    value={form.preferredSessionMinutes}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        preferredSessionMinutes: Number(e.target.value) || 50,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  >
                    <option value={45}>45 minutes</option>
                    <option value={50}>50 minutes</option>
                    <option value={60}>60 minutes</option>
                    <option value={90}>90 minutes</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="planner-rev-goal"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Daily Revision Goal (min)
                  </label>
                  <input
                    id="planner-rev-goal"
                    type="number"
                    min={15}
                    max={240}
                    step={15}
                    value={form.dailyRevisionGoalMinutes}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        dailyRevisionGoalMinutes: Math.max(15, Number(e.target.value) || 45),
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-mcq-goal"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Daily Question Practice Goal
                  </label>
                  <input
                    id="planner-mcq-goal"
                    type="number"
                    min={15}
                    max={400}
                    step={5}
                    value={form.dailyMcqGoal}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        dailyMcqGoal: Math.max(15, Number(e.target.value) || 60),
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-mock-pref"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Weekly / Mock Test Preference
                  </label>
                  <select
                    id="planner-mock-pref"
                    value={form.weeklyMockPreference}
                    onChange={(e) =>
                      setForm({ ...form, weeklyMockPreference: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  >
                    <option value="Sunday Part Syllabus Test">Sunday Part Syllabus Test</option>
                    <option value="Sunday Full NEET Mock">Sunday Full NEET Mock</option>
                    <option value="Bi-Weekly Cumulative Test">Bi-Weekly Cumulative Test</option>
                  </select>
                </div>
              </div>

              {/* Completed Chapters & Difficult Chapters */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-4">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Chapters Already Completed ({form.completedChapterIds.length})
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {NEET_SYLLABUS_CATALOG.map((chap) => {
                      const checked = form.completedChapterIds.includes(chap.id);
                      return (
                        <label
                          key={chap.id}
                          className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              toggleChapterInList('completedChapterIds', chap.id)
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="truncate">
                            {chap.subject} · {chap.title}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-4">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Difficult Chapters ({form.difficultChapterIds.length})
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                    {NEET_SYLLABUS_CATALOG.map((chap) => {
                      const checked = form.difficultChapterIds.includes(chap.id);
                      return (
                        <label
                          key={chap.id}
                          className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              toggleChapterInList('difficultChapterIds', chap.id)
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span className="truncate">
                            {chap.subject} · {chap.title}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Saved locally and reused across weekly &amp; monthly plans
          </span>
          <button
            type="submit"
            className="min-h-[46px] px-6 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold hover:opacity-95 transition-opacity cursor-pointer"
          >
            {isFirstRun ? 'Save & Open Planner' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}
