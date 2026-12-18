import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Loader2,
  Paperclip,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { addDaysIso, formatDateIso } from '../../data/neetPlannerSyllabus';
import {
  ATTACHMENT_ACCEPT,
  deletePrivateFiles,
  uploadPrivateFile,
} from '../../services/supabaseStorage';
import type { NeetSubject } from '../../types/community';
import type {
  PlannerTask,
  PlannerTaskCategory,
  SmartReplanProposal,
  StudyPlannerState,
  TaskPriority,
} from '../../types/planner';
import type { StoredAttachment } from '../../types/storage';
import { sanitizePlainText } from '../../utils/sanitize';
import { PrivateAttachmentList } from '../PrivateAttachmentPreview';

interface PlannerWeeklyViewProps {
  authUserId?: string;
  state: StudyPlannerState;
  weekStartIso: string;
  aiLoading: boolean;
  weeklyAiRemaining: number;
  onShiftWeek: (deltaDays: number) => void;
  onToggleTask: (taskId: string) => void;
  onSaveTask: (task: PlannerTask, newUploadPaths?: string[]) => Promise<string | null> | void;
  onDeleteTask: (taskId: string) => void;
  onRemoveTaskAttachment?: (task: PlannerTask, att: StoredAttachment) => Promise<string | null>;
  onMoveTaskToDate: (taskId: string, nextDate: string) => void;
  onUpdateWeeklyTargets: (targets: StudyPlannerState['weeklyTargets']) => void;
  onGenerateAiWeeklyPlan: () => void;
  onOpenSmartReplan: () => void;
  replanProposal: SmartReplanProposal | null;
  onConfirmSmartReplan: () => void;
  onEnhanceReplanWithAi: () => void;
  onDismissSmartReplan: () => void;
}

const SUBJECT_ACCENT: Record<NeetSubject, string> = {
  Physics: 'text-blue-600 dark:text-blue-400',
  Chemistry: 'text-violet-600 dark:text-violet-400',
  Biology: 'text-emerald-600 dark:text-emerald-400',
  Strategy: 'text-amber-600 dark:text-amber-400',
};

const CATEGORY_LABEL: Record<PlannerTaskCategory, string> = {
  chapter: 'Chapter',
  lecture: 'Lecture',
  ncert: 'NCERT',
  dpp: 'DPP Practice',
  pyq: 'PYQ Drill',
  revision: 'Revision',
  mock: 'Mock Test',
  break: 'Break',
};

export function PlannerWeeklyView({
  authUserId,
  state,
  weekStartIso,
  aiLoading,
  weeklyAiRemaining,
  onShiftWeek,
  onToggleTask,
  onSaveTask,
  onDeleteTask,
  onRemoveTaskAttachment,
  onMoveTaskToDate,
  onUpdateWeeklyTargets,
  onGenerateAiWeeklyPlan,
  onOpenSmartReplan,
  replanProposal,
  onConfirmSmartReplan,
  onEnhanceReplanWithAi,
  onDismissSmartReplan,
}: PlannerWeeklyViewProps) {
  const todayIso = formatDateIso(new Date());
  const weekEndIso = addDaysIso(weekStartIso, 6);

  const [selectedDayIso, setSelectedDayIso] = useState<string>('all');
  const [editingTargets, setEditingTargets] = useState(false);
  const [targetsDraft, setTargetsDraft] = useState(state.weeklyTargets);
  const [addingTask, setAddingTask] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskSubject, setTaskSubject] = useState<NeetSubject>('Physics');
  const [taskCategory, setTaskCategory] = useState<PlannerTaskCategory>('chapter');
  const [taskDate, setTaskDate] = useState(todayIso);
  const [taskDuration, setTaskDuration] = useState(50);
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskAttachments, setTaskAttachments] = useState<StoredAttachment[]>([]);
  const [taskUploading, setTaskUploading] = useState(false);
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskAttachmentError, setTaskAttachmentError] = useState<string | null>(null);
  const [removingAttId, setRemovingAttId] = useState<string | null>(null);
  const draftTaskIdRef = useRef<string>(`custom-${Date.now().toString(36)}`);
  const sessionUploadedPathsRef = useRef<string[]>([]);
  const removedExistingPathsRef = useRef<string[]>([]);
  const taskFileInputRef = useRef<HTMLInputElement>(null);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysIso(weekStartIso, i);
      const dt = new Date(`${iso}T00:00:00`);
      return {
        iso,
        shortDay: dt.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: dt.getDate(),
        fullLabel: dt.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }),
      };
    });
  }, [weekStartIso]);

  const weekTasks = useMemo(
    () =>
      state.tasks
        .filter((t) => t.date >= weekStartIso && t.date <= weekEndIso)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [state.tasks, weekStartIso, weekEndIso]
  );

  const visibleDays =
    selectedDayIso === 'all'
      ? weekDays
      : weekDays.filter((d) => d.iso === selectedDayIso);

  const nonBreakTasks = weekTasks.filter((t) => t.category !== 'break');
  const completedCount = nonBreakTasks.filter((t) => t.completed).length;
  const completionPct =
    nonBreakTasks.length > 0
      ? Math.round((completedCount / nonBreakTasks.length) * 100)
      : 0;
  const plannedHours = Number(
    (nonBreakTasks.reduce((s, t) => s + t.durationMinutes, 0) / 60).toFixed(1)
  );
  const completedHours = Number(
    (
      nonBreakTasks
        .filter((t) => t.completed)
        .reduce((s, t) => s + t.durationMinutes, 0) / 60
    ).toFixed(1)
  );

  const startNewTaskForm = (defaultDate?: string) => {
    setEditingTaskId(null);
    draftTaskIdRef.current = `custom-${Date.now().toString(36)}`;
    sessionUploadedPathsRef.current = [];
    removedExistingPathsRef.current = [];
    setTaskTitle('');
    setTaskSubject('Physics');
    setTaskCategory('chapter');
    setTaskDate(defaultDate ?? (selectedDayIso !== 'all' ? selectedDayIso : todayIso));
    setTaskDuration(state.setup.preferredSessionMinutes || 50);
    setTaskPriority('medium');
    setTaskAttachments([]);
    setTaskAttachmentError(null);
    setAddingTask(true);
  };

  const startEditTask = (task: PlannerTask) => {
    setEditingTaskId(task.id);
    draftTaskIdRef.current = task.id;
    sessionUploadedPathsRef.current = [];
    removedExistingPathsRef.current = [];
    setTaskTitle(task.title);
    setTaskSubject(task.subject);
    setTaskCategory(task.category);
    setTaskDate(task.date);
    setTaskDuration(task.durationMinutes);
    setTaskPriority(task.priority);
    setTaskAttachments(task.attachments ?? []);
    setTaskAttachmentError(null);
    setAddingTask(true);
  };

  const cancelTaskForm = async () => {
    const unsavedPaths = sessionUploadedPathsRef.current;
    sessionUploadedPathsRef.current = [];
    removedExistingPathsRef.current = [];
    setAddingTask(false);
    setEditingTaskId(null);
    setTaskAttachments([]);
    setTaskAttachmentError(null);
    if (unsavedPaths.length > 0 && authUserId) {
      await deletePrivateFiles(authUserId, unsavedPaths);
    }
  };

  const handleTaskFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!authUserId) {
      setTaskAttachmentError('Sign in required to attach private study files.');
      return;
    }

    setTaskAttachmentError(null);
    setTaskUploading(true);
    const uploaded: StoredAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      const res = await uploadPrivateFile({
        userId: authUserId,
        featureName: 'weekly_tasks',
        itemId: draftTaskIdRef.current,
        file,
        kind: 'attachment',
      });
      if (!res.ok || !res.attachment) {
        setTaskAttachmentError(res.error ?? `Failed to upload ${file.name}.`);
        break;
      }
      sessionUploadedPathsRef.current.push(res.attachment.path);
      uploaded.push(res.attachment);
    }
    if (uploaded.length > 0) {
      setTaskAttachments((prev) => [...prev, ...uploaded]);
    }
    setTaskUploading(false);
  };

  const handleRemoveDraftAttachment = async (att: StoredAttachment) => {
    setRemovingAttId(att.id);
    setTaskAttachments((prev) => prev.filter((a) => a.id !== att.id));
    if (sessionUploadedPathsRef.current.includes(att.path)) {
      sessionUploadedPathsRef.current = sessionUploadedPathsRef.current.filter(
        (p) => p !== att.path
      );
      if (authUserId) {
        await deletePrivateFiles(authUserId, [att.path]);
      }
    } else {
      removedExistingPathsRef.current.push(att.path);
    }
    setRemovingAttId(null);
  };

  const handleTaskSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = sanitizePlainText(taskTitle, 120);
    if (!cleanTitle || taskUploading || taskSaving) return;
    const existing = editingTaskId
      ? state.tasks.find((t) => t.id === editingTaskId)
      : undefined;

    setTaskSaving(true);
    setTaskAttachmentError(null);
    const newUploads = [...sessionUploadedPathsRef.current];
    const removedOld = [...removedExistingPathsRef.current];

    const err = await onSaveTask(
      {
        id: existing?.id ?? draftTaskIdRef.current,
        title: cleanTitle,
        subject: taskSubject,
        category: taskCategory,
        date: taskDate,
        durationMinutes: Math.max(10, Math.min(240, taskDuration)),
        completed: existing?.completed ?? false,
        priority: taskPriority,
        chapterId: existing?.chapterId,
        source: existing?.source ?? 'custom',
        attachments: taskAttachments,
      },
      newUploads
    );
    setTaskSaving(false);

    if (typeof err === 'string' && err) {
      setTaskAttachmentError(err);
      return;
    }

    if (removedOld.length > 0 && authUserId) {
      await deletePrivateFiles(authUserId, removedOld);
    }

    sessionUploadedPathsRef.current = [];
    removedExistingPathsRef.current = [];
    setAddingTask(false);
    setEditingTaskId(null);
    setTaskAttachments([]);
  };

  return (
    <div className="space-y-6">
      {/* Weekly Overview & Action Controls */}
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onShiftWeek(-7)}
                aria-label="Previous week"
                className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-indigo-300 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white tabular-nums">
                {weekDays[0]?.fullLabel} – {weekDays[6]?.fullLabel}
              </span>
              <button
                type="button"
                onClick={() => onShiftWeek(7)}
                aria-label="Next week"
                className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-indigo-300 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {completedCount}/{nonBreakTasks.length} tasks done ({completionPct}%) ·{' '}
              {completedHours}h / {plannedHours}h scheduled · Target:{' '}
              {state.weeklyTargets.hours}h, {state.weeklyTargets.mcqs} MCQs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenSmartReplan}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:border-indigo-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Smart Replan</span>
            </button>

            <button
              type="button"
              disabled={aiLoading}
              onClick={onGenerateAiWeeklyPlan}
              className="min-h-[42px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {aiLoading
                  ? 'Generating...'
                  : `AI Weekly Plan (${weeklyAiRemaining}/4 left)`}
              </span>
            </button>
          </div>
        </div>

        {/* Completion Progress Bar & Target Adjuster */}
        <div className="mt-4">
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${completionPct}%` }}
              className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Goal: {state.weeklyTargets.chapters} chapters</span>
              <span aria-hidden="true">·</span>
              <span>{state.weeklyTargets.revisions} revisions</span>
              <span aria-hidden="true">·</span>
              <span>{state.weeklyTargets.mcqs} MCQs</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setTargetsDraft(state.weeklyTargets);
                  setEditingTargets((prev) => !prev);
                }}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {editingTargets ? 'Cancel Target Edit' : 'Adjust Weekly Targets'}
              </button>
              <button
                type="button"
                onClick={() => startNewTaskForm()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </div>
          </div>

          {editingTargets && (
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Weekly Hours
                </label>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={targetsDraft.hours}
                  onChange={(e) =>
                    setTargetsDraft({
                      ...targetsDraft,
                      hours: Math.max(5, Number(e.target.value) || 20),
                    })
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Weekly MCQs
                </label>
                <input
                  type="number"
                  min={50}
                  max={2000}
                  step={25}
                  value={targetsDraft.mcqs}
                  onChange={(e) =>
                    setTargetsDraft({
                      ...targetsDraft,
                      mcqs: Math.max(50, Number(e.target.value) || 200),
                    })
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Chapters
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={targetsDraft.chapters}
                  onChange={(e) =>
                    setTargetsDraft({
                      ...targetsDraft,
                      chapters: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Revisions
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={targetsDraft.revisions}
                  onChange={(e) =>
                    setTargetsDraft({
                      ...targetsDraft,
                      revisions: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateWeeklyTargets(targetsDraft);
                  setEditingTargets(false);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-medium cursor-pointer"
              >
                Save Targets
              </button>
            </div>
          )}
        </div>

        {/* Day Filter Strip Inside Week */}
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedDayIso('all')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              selectedDayIso === 'all'
                ? 'breakloop-gradient-bg text-white'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            Entire Week
          </button>
          {weekDays.map((d) => {
            const active = selectedDayIso === d.iso;
            const isToday = d.iso === todayIso;
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => setSelectedDayIso(d.iso)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'breakloop-gradient-bg text-white'
                    : isToday
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                {d.shortDay} {d.dayNum}
              </button>
            );
          })}
        </div>
      </section>

      {/* Smart Replan Confirmation Dialog */}
      {replanProposal && (
        <section
          role="dialog"
          aria-label="Smart Replan Preview"
          className="rounded-3xl bg-white dark:bg-[#111726] border border-indigo-300 dark:border-indigo-700 p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                Smart Replan Preview ·{' '}
                {replanProposal.source === 'gemini' ? 'Gemini AI Reasoning' : 'Local Logic'}
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-950 dark:text-white">
                Review Proposed Weekly Adjustment
              </h3>
            </div>
            <button
              type="button"
              disabled={aiLoading}
              onClick={onEnhanceReplanWithAi}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiLoading ? 'Analyzing...' : 'Refine Reasoning with AI'}</span>
            </button>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-200">{replanProposal.summary}</p>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Tasks moved: {replanProposal.movedTasksCount}</span>
            <span aria-hidden="true">·</span>
            <span>Priority/revision preserved: {replanProposal.preservedPriorityCount}</span>
            <span aria-hidden="true">·</span>
            <span>Balanced weekly load: {replanProposal.weeklyHoursAfter}h</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{replanProposal.reason}</p>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <button
              type="button"
              onClick={onDismissSmartReplan}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirmSmartReplan}
              className="min-h-[42px] px-5 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold cursor-pointer"
            >
              Apply Revised Plan
            </button>
          </div>
        </section>
      )}

      {/* Add / Edit Task Form */}
      {addingTask && (
        <form
          onSubmit={handleTaskSubmit}
          className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4"
        >
          <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
            {editingTaskId ? 'Edit Study Task' : 'Add Custom Study Task'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Task Title
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Electrostatics Gauss Law 40 PYQs"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Subject
              </label>
              <select
                value={taskSubject}
                onChange={(e) => setTaskSubject(e.target.value as NeetSubject)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="Physics">Physics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Biology">Biology</option>
                <option value="Strategy">Mock / Break / Strategy</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Task Type
              </label>
              <select
                value={taskCategory}
                onChange={(e) => setTaskCategory(e.target.value as PlannerTaskCategory)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
              >
                {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Duration (min)
              </label>
              <input
                type="number"
                min={10}
                max={240}
                step={5}
                value={taskDuration}
                onChange={(e) => setTaskDuration(Math.max(10, Number(e.target.value) || 30))}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm tabular-nums text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Priority
              </label>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                ref={taskFileInputRef}
                type="file"
                multiple
                accept={ATTACHMENT_ACCEPT}
                onChange={(e) => void handleTaskFilesSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={taskUploading || taskSaving || !authUserId}
                onClick={() => taskFileInputRef.current?.click()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
              >
                {taskUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5" />
                )}
                <span>{taskUploading ? 'Uploading...' : 'Attach Study File'}</span>
              </button>
              <span className="text-[11px] text-slate-400">
                JPG, PNG, WebP, GIF, PDF, TXT · Max 5 MB
              </span>
            </div>

            <PrivateAttachmentList
              attachments={taskAttachments}
              onRemove={(att) => void handleRemoveDraftAttachment(att)}
              removingId={removingAttId}
              compact
            />

            {taskAttachmentError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{taskAttachmentError}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => void cancelTaskForm()}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={taskUploading || taskSaving}
              className="min-h-[40px] px-5 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {taskSaving ? 'Saving...' : editingTaskId ? 'Save Changes' : 'Add to Week'}
            </button>
          </div>
        </form>
      )}

      {/* Automatically Distributed Daily Tasks Within Weekly View */}
      <div className="space-y-4">
        {visibleDays.map((day) => {
          const dayTasks = weekTasks.filter((t) => t.date === day.iso);
          const dayMins = dayTasks.reduce((s, t) => s + t.durationMinutes, 0);
          const dayDone = dayTasks.filter((t) => t.completed).length;

          return (
            <section
              key={day.iso}
              className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                    {day.fullLabel}
                  </h3>
                  {day.iso === todayIso && (
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      · Today
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    {dayDone}/{dayTasks.length} done · {(dayMins / 60).toFixed(1)}h
                  </span>
                  <button
                    type="button"
                    onClick={() => startNewTaskForm(day.iso)}
                    className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </div>

              {dayTasks.length === 0 ? (
                <p className="px-5 py-5 text-xs text-slate-500 dark:text-slate-400">
                  No tasks scheduled for this day yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {dayTasks.map((task) => (
                    <div
                      key={task.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onToggleTask(task.id)}
                          aria-label={
                            task.completed ? 'Mark task incomplete' : 'Mark task complete'
                          }
                          className={`mt-0.5 h-6 w-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                            task.completed
                              ? 'breakloop-gradient-bg border-transparent text-white'
                              : 'border-slate-300 dark:border-slate-700 hover:border-indigo-400'
                          }`}
                        >
                          {task.completed && <Check className="w-3.5 h-3.5" />}
                        </button>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold ${
                              task.completed
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-950 dark:text-white'
                            }`}
                          >
                            {task.title}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span className={`font-semibold ${SUBJECT_ACCENT[task.subject]}`}>
                              {task.subject}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{CATEGORY_LABEL[task.category]}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {task.durationMinutes} min
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{task.priority} priority</span>
                          </div>
                          {task.attachments && task.attachments.length > 0 && (
                            <div className="mt-2">
                              <PrivateAttachmentList
                                attachments={task.attachments}
                                onRemove={
                                  onRemoveTaskAttachment
                                    ? async (att) => {
                                        setRemovingAttId(att.id);
                                        await onRemoveTaskAttachment(task, att);
                                        setRemovingAttId(null);
                                      }
                                    : undefined
                                }
                                removingId={removingAttId}
                                compact
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pl-9 sm:pl-0 shrink-0">
                        {!task.completed && (
                          <button
                            type="button"
                            onClick={() => onMoveTaskToDate(task.id, addDaysIso(task.date, 1))}
                            title="Move to next day"
                            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 hover:border-indigo-300 cursor-pointer"
                          >
                            <span>Next day</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditTask(task)}
                          aria-label="Edit task"
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-500 hover:text-indigo-600 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label="Delete task"
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
