import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { formatDateIso, NEET_SYLLABUS_CATALOG } from '../../data/neetPlannerSyllabus';
import {
  ATTACHMENT_ACCEPT,
  deletePrivateFiles,
  uploadPrivateFile,
} from '../../services/supabaseStorage';
import type {
  BacklogItem,
  BacklogKind,
  PlannerSubject,
  RevisionEntry,
  StudyPlannerState,
  TaskPriority,
} from '../../types/planner';
import type { StoredAttachment } from '../../types/storage';
import { computeGoalProgress } from '../../utils/plannerEngine';
import { sanitizePlainText } from '../../utils/sanitize';
import { PrivateAttachmentList } from '../PrivateAttachmentPreview';

interface GoalsViewProps {
  state: StudyPlannerState;
  weekStartIso: string;
  aiLoading: boolean;
  onUpdateGoalTarget: (goalId: string, target: number) => void;
  onRequestAiGoalAdvice: () => void;
}

export function PlannerGoalsView({
  state,
  weekStartIso,
  aiLoading,
  onUpdateGoalTarget,
  onRequestAiGoalAdvice,
}: GoalsViewProps) {
  const goalResults = state.goals.map((g) => ({
    goal: g,
    ...computeGoalProgress(g, state, weekStartIso),
  }));
  const hasUnrealisticWarning = goalResults.some((r) => Boolean(r.unrealisticWarning));

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <Target className="w-4 h-4" />
              <span>Automated Goal Tracking</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-950 dark:text-white">
              NEET Study Goals
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              All progress updates automatically via local calculations without API calls.
            </p>
          </div>

          {hasUnrealisticWarning && (
            <button
              type="button"
              disabled={aiLoading}
              onClick={onRequestAiGoalAdvice}
              className="min-h-[42px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiLoading ? 'Analyzing...' : 'Get AI Goal Adjustment Advice'}</span>
            </button>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {goalResults.map(({ goal, current, pct, unrealisticWarning }) => (
            <div
              key={goal.id}
              className="rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-950 dark:text-white">
                  {goal.title}
                </p>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  aria-label={`Target for ${goal.title}`}
                  value={goal.target}
                  onChange={(e) =>
                    onUpdateGoalTarget(goal.id, Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-20 px-2.5 py-1 rounded-lg bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 text-xs font-mono text-right tabular-nums text-slate-900 dark:text-white"
                />
              </div>

              <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {current} / {goal.target} {goal.unit}
                </span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {pct}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${pct}%` }}
                  className="h-full rounded-full breakloop-gradient-bg transition-all duration-300"
                />
              </div>

              {unrealisticWarning && (
                <p className="mt-2.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{unrealisticWarning}</span>
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

interface BacklogViewProps {
  authUserId?: string;
  backlog: BacklogItem[];
  aiLoading: boolean;
  strategyRemaining: number;
  onAddBacklog: (item: BacklogItem) => Promise<string | null> | void;
  onToggleBacklog: (id: string) => void;
  onUpdatePriority: (id: string, priority: TaskPriority) => void;
  onRescheduleBacklog: (id: string, dueDate: string) => void;
  onDeleteBacklog: (id: string) => void;
  onRemoveBacklogAttachment?: (
    item: BacklogItem,
    att: StoredAttachment
  ) => Promise<string | null>;
  onAutoSlotWeek: () => void;
  onAnalyzeBacklogAi: () => void;
}

const BACKLOG_KIND_LABELS: Record<BacklogKind, string> = {
  lectures: 'Pending Lecture',
  notes: 'Pending Notes',
  dpp: 'Pending DPP',
  questions: 'Pending Chapter Qs',
  revisions: 'Pending Revision',
  ncert: 'Pending NCERT',
};

export function PlannerBacklogView({
  authUserId,
  backlog,
  aiLoading,
  strategyRemaining,
  onAddBacklog,
  onToggleBacklog,
  onUpdatePriority,
  onRescheduleBacklog,
  onDeleteBacklog,
  onRemoveBacklogAttachment,
  onAutoSlotWeek,
  onAnalyzeBacklogAi,
}: BacklogViewProps) {
  const todayIso = formatDateIso(new Date());
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<PlannerSubject>('Physics');
  const [kind, setKind] = useState<BacklogKind>('lectures');
  const [priority, setPriority] = useState<TaskPriority>('high');
  const [minutes, setMinutes] = useState(45);
  const [dueDate] = useState(todayIso);
  const [pendingAttachments, setPendingAttachments] = useState<StoredAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [removingAttId, setRemovingAttId] = useState<string | null>(null);
  const draftBacklogIdRef = useRef<string>(`bl-${Date.now().toString(36)}`);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pendingCount = backlog.filter((b) => !b.completed).length;
  const completedCount = backlog.filter((b) => b.completed).length;

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!authUserId) {
      setAttachmentError('Sign in required to attach private backlog files.');
      return;
    }

    setAttachmentError(null);
    setUploading(true);
    const uploaded: StoredAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      const res = await uploadPrivateFile({
        userId: authUserId,
        featureName: 'backlog_items',
        itemId: draftBacklogIdRef.current,
        file,
        kind: 'attachment',
      });
      if (!res.ok || !res.attachment) {
        setAttachmentError(res.error ?? `Failed to upload ${file.name}.`);
        break;
      }
      uploaded.push(res.attachment);
    }
    if (uploaded.length > 0) {
      setPendingAttachments((prev) => [...prev, ...uploaded]);
    }
    setUploading(false);
  };

  const handleRemovePending = async (att: StoredAttachment) => {
    setRemovingAttId(att.id);
    setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id));
    if (authUserId) {
      const delRes = await deletePrivateFiles(authUserId, [att.path]);
      if (!delRes.ok && delRes.error) {
        setAttachmentError(delRes.error);
      }
    }
    setRemovingAttId(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = sanitizePlainText(title, 100);
    if (!cleanTitle || uploading || saving) return;

    setSaving(true);
    setAttachmentError(null);
    const err = await onAddBacklog({
      id: draftBacklogIdRef.current,
      title: cleanTitle,
      subject,
      kind,
      priority,
      estimatedMinutes: Math.max(15, minutes),
      dueDate,
      completed: false,
      attachments: pendingAttachments,
    });
    setSaving(false);

    if (typeof err === 'string' && err) {
      setAttachmentError(err);
      setPendingAttachments([]);
      draftBacklogIdRef.current = `bl-${Date.now().toString(36)}`;
      return;
    }

    setTitle('');
    setPendingAttachments([]);
    draftBacklogIdRef.current = `bl-${Date.now().toString(36)}`;
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
              Intelligent Backlog Manager
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {pendingCount} pending · {completedCount} cleared · Track lectures, notes, DPPs, questions, revisions &amp; NCERT
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onAutoSlotWeek}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
            >
              Auto-Slot into Week
            </button>
            <button
              type="button"
              disabled={aiLoading}
              onClick={onAnalyzeBacklogAi}
              className="min-h-[42px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {aiLoading
                  ? 'Analyzing...'
                  : `Analyze Backlog Strategy (${strategyRemaining}/3 left)`}
              </span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Backlog Item
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Ray Optics Lecture #3"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Subject
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value as PlannerSubject)}
              className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs"
            >
              <option value="Physics">Physics</option>
              <option value="Chemistry">Chemistry</option>
              <option value="Biology">Biology</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Category
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as BacklogKind)}
              className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs"
            >
              {Object.entries(BACKLOG_KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Priority &amp; Min
            </label>
            <div className="flex gap-1.5">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="flex-1 min-h-[40px] px-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <input
                type="number"
                min={15}
                max={180}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value) || 45)}
                className="w-14 min-h-[40px] px-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={uploading || saving}
            className="min-h-[40px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Add Backlog'}</span>
          </button>
        </form>

        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              onChange={(e) => void handleFilesSelected(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading || saving || !authUserId}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Paperclip className="w-3.5 h-3.5" />
              )}
              <span>{uploading ? 'Uploading...' : 'Attach Lecture / DPP File'}</span>
            </button>
            <span className="text-[11px] text-slate-400">
              JPG, PNG, WebP, GIF, PDF, TXT · Max 5 MB
            </span>
          </div>

          <PrivateAttachmentList
            attachments={pendingAttachments}
            onRemove={(att) => void handleRemovePending(att)}
            removingId={removingAttId}
            compact
          />

          {attachmentError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{attachmentError}</p>
          )}
        </div>

        <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80">
          {backlog.map((item) => (
            <div
              key={item.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onToggleBacklog(item.id)}
                  aria-label="Toggle backlog complete"
                  className={`mt-0.5 h-5 w-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                    item.completed
                      ? 'breakloop-gradient-bg border-transparent text-white'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {item.completed && <Check className="w-3 h-3" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-semibold ${
                      item.completed
                        ? 'line-through text-slate-400'
                        : 'text-slate-950 dark:text-white'
                    }`}
                  >
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {item.subject} · {BACKLOG_KIND_LABELS[item.kind]} · {item.estimatedMinutes} min · Target {item.dueDate}
                  </p>
                  {item.attachments && item.attachments.length > 0 && (
                    <div className="mt-2">
                      <PrivateAttachmentList
                        attachments={item.attachments}
                        onRemove={
                          onRemoveBacklogAttachment
                            ? async (att) => {
                                setRemovingAttId(att.id);
                                const err = await onRemoveBacklogAttachment(item, att);
                                if (err) setAttachmentError(err);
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

              <div className="flex items-center gap-2 pl-8 sm:pl-0 shrink-0">
                <select
                  aria-label={`Priority for ${item.title}`}
                  value={item.priority}
                  onChange={(e) =>
                    onUpdatePriority(item.id, e.target.value as TaskPriority)
                  }
                  className="min-h-[34px] px-2 rounded-lg bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-[11px]"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <input
                  type="date"
                  aria-label={`Target date for ${item.title}`}
                  value={item.dueDate}
                  onChange={(e) => onRescheduleBacklog(item.id, e.target.value)}
                  className="min-h-[34px] px-2 rounded-lg bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => onDeleteBacklog(item.id)}
                  aria-label="Delete backlog item"
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

interface RevisionViewProps {
  revisions: RevisionEntry[];
  aiLoading: boolean;
  strategyRemaining: number;
  onCompleteRevision: (id: string) => void;
  onAddRevisionChapter: (chapterId: string, isWeak: boolean) => void;
  onToggleWeakRevision: (id: string) => void;
  onRequestAiRevisionStrategy: () => void;
}

export function PlannerRevisionView({
  revisions,
  aiLoading,
  strategyRemaining,
  onCompleteRevision,
  onAddRevisionChapter,
  onToggleWeakRevision,
  onRequestAiRevisionStrategy,
}: RevisionViewProps) {
  const todayIso = formatDateIso(new Date());
  const [selectedChapterId, setSelectedChapterId] = useState(NEET_SYLLABUS_CATALOG[0].id);
  const [markWeak, setMarkWeak] = useState(false);

  const sorted = [...revisions].sort((a, b) => {
    if (a.isWeakChapter !== b.isWeakChapter) return a.isWeakChapter ? -1 : 1;
    return a.nextRevisionDate.localeCompare(b.nextRevisionDate);
  });

  const totalDone = revisions.reduce((s, r) => s + r.completedCount, 0);
  const dueNow = revisions.filter((r) => r.nextRevisionDate <= todayIso).length;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <CalendarClock className="w-4 h-4" />
              <span>Spaced Revision Cycles</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-950 dark:text-white">
              NEET Revision Planner
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {dueNow} due today · {totalDone} revisions completed · Weak chapters prioritized automatically
            </p>
          </div>

          <button
            type="button"
            disabled={aiLoading}
            onClick={onRequestAiRevisionStrategy}
            className="min-h-[42px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {aiLoading
                ? 'Analyzing...'
                : `AI Revision Strategy (${strategyRemaining}/3 left)`}
            </span>
          </button>
        </div>

        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Choose chapter to schedule revision"
            value={selectedChapterId}
            onChange={(e) => setSelectedChapterId(e.target.value)}
            className="flex-1 min-w-[200px] min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-xs"
          >
            {NEET_SYLLABUS_CATALOG.map((c) => (
              <option key={c.id} value={c.id}>
                {c.subject} · {c.title}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={markWeak}
              onChange={(e) => setMarkWeak(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Weak chapter</span>
          </label>
          <button
            type="button"
            onClick={() => onAddRevisionChapter(selectedChapterId, markWeak)}
            className="min-h-[40px] px-4 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold cursor-pointer"
          >
            Schedule Revision
          </button>
        </div>

        <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80">
          {sorted.map((entry) => {
            const isDue = entry.nextRevisionDate <= todayIso;
            const stageLabel =
              entry.stage === 1
                ? '1st Revision'
                : entry.stage === 2
                  ? '2nd Revision'
                  : '3rd+ Revision';
            return (
              <div
                key={entry.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-950 dark:text-white">
                    {entry.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {entry.subject} · {stageLabel} · Next: {entry.nextRevisionDate}
                    {isDue ? ' (Due now)' : ''}
                    {entry.isWeakChapter ? ' · Weak priority' : ''} · {entry.completedCount} done
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleWeakRevision(entry.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer ${
                      entry.isWeakChapter
                        ? 'border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {entry.isWeakChapter ? 'Weak Priority' : 'Mark Weak'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompleteRevision(entry.id)}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl breakloop-gradient-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Mark Revised</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
