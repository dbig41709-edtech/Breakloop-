import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Loader2,
  Paperclip,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { NEET_CHAPTERS } from '../data/neetCurriculum';
import { recordStudySession } from '../services/realAnalyticsService';
import {
  ATTACHMENT_ACCEPT,
  deletePrivateFiles,
  uploadPrivateFile,
} from '../services/supabaseStorage';
import type { StudyNoteItem } from '../types/appState';
import { NeetSubject } from '../types/community';
import type { StoredAttachment } from '../types/storage';
import { sanitizePlainText } from '../utils/sanitize';
import { PrivateAttachmentList } from './PrivateAttachmentPreview';
import { ScreenHeader } from './ScreenHeader';

interface StudySectionProps {
  focusSubject: NeetSubject;
  completedSessions: number;
  revisedChapterIds: string[];
  authUserId?: string;
  studyNotes?: StudyNoteItem[];
  onCreateStudyNote?: (note: StudyNoteItem) => Promise<{ ok: boolean; error?: string }>;
  onDeleteStudyNote?: (note: StudyNoteItem) => Promise<string | null>;
  onRemoveStudyNoteAttachment?: (
    note: StudyNoteItem,
    att: StoredAttachment
  ) => Promise<string | null>;
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings: () => void;
  onCompleteSession: (
    minutes: number,
    subject: NeetSubject,
    chapterId?: string,
    chapterTitle?: string
  ) => void;
  onOpenChapter: (chapterId: string) => void;
}

const DURATIONS = [15, 25, 45] as const;
const SUBJECTS: Array<Exclude<NeetSubject, 'Strategy'>> = ['Physics', 'Chemistry', 'Biology'];

export function StudySection({
  focusSubject,
  completedSessions,
  revisedChapterIds,
  authUserId,
  studyNotes = [],
  onCreateStudyNote,
  onDeleteStudyNote,
  onRemoveStudyNoteAttachment,
  showBack = false,
  onBack,
  onOpenSettings,
  onCompleteSession,
  onOpenChapter,
}: StudySectionProps) {
  const initialSubj: Exclude<NeetSubject, 'Strategy'> =
    focusSubject === 'Strategy' ? 'Physics' : focusSubject;

  const [workspaceMode, setWorkspaceMode] = useState<'chapters' | 'timer'>('chapters');
  const [chapterFilter, setChapterFilter] = useState<'All' | Exclude<NeetSubject, 'Strategy'>>('All');

  const [subject, setSubject] = useState<Exclude<NeetSubject, 'Strategy'>>(initialSubj);
  const [selectedChapterId, setSelectedChapterId] = useState<string>('');
  const [durationMin, setDurationMin] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionNote, setSessionNote] = useState('');
  const [justLogged, setJustLogged] = useState(false);
  const [recordingSession, setRecordingSession] = useState(false);

  // Active elapsed seconds (excluding pause intervals)
  const activeElapsedSecondsRef = useRef<number>(0);
  const sessionStartTimeRef = useRef<string | null>(null);
  const isLoggingRef = useRef(false);

  const [noteAttachments, setNoteAttachments] = useState<StoredAttachment[]>([]);
  const [noteUploading, setNoteUploading] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteNotice, setNoteNotice] = useState<string | null>(null);
  const [removingAttId, setRemovingAttId] = useState<string | null>(null);
  const draftNoteIdRef = useRef<string>(`note-${Date.now().toString(36)}`);
  const noteFileInputRef = useRef<HTMLInputElement>(null);

  // Focus timer ticking
  useEffect(() => {
    if (!running) return;

    if (!sessionStartTimeRef.current) {
      sessionStartTimeRef.current = new Date().toISOString();
    }

    const timer = window.setInterval(() => {
      activeElapsedSecondsRef.current += 1;
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          void handleFinishSession();
          return durationMin * 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [running, durationMin]);

  const selectDuration = (mins: number) => {
    setRunning(false);
    setDurationMin(mins);
    setSecondsLeft(mins * 60);
    setJustLogged(false);
    activeElapsedSecondsRef.current = 0;
    sessionStartTimeRef.current = null;
  };

  const handleFinishSession = async (overrideDurationMinutes?: number) => {
    if (isLoggingRef.current) return;
    isLoggingRef.current = true;
    setRecordingSession(true);

    const activeSec = activeElapsedSecondsRef.current;
    // Calculate actual study duration without counting paused time
    const calcMinutes = overrideDurationMinutes ?? Math.max(1, Math.round(activeSec / 60));
    const nowIso = new Date().toISOString();
    const startIso = sessionStartTimeRef.current || new Date(Date.now() - calcMinutes * 60000).toISOString();

    const targetChapter = NEET_CHAPTERS.find((c) => c.id === selectedChapterId);

    if (authUserId) {
      const cleanNote = sanitizePlainText(sessionNote, 500, true);
      await recordStudySession(authUserId, {
        subject,
        chapterId: targetChapter?.id,
        chapterTitle: targetChapter?.title,
        durationMinutes: calcMinutes,
        startedAt: startIso,
        endedAt: nowIso,
        sessionType: 'focus',
        notes: cleanNote || undefined,
      });
    }

    onCompleteSession(calcMinutes, subject, targetChapter?.id, targetChapter?.title);

    activeElapsedSecondsRef.current = 0;
    sessionStartTimeRef.current = null;
    setRunning(false);
    setJustLogged(true);
    setRecordingSession(false);
    isLoggingRef.current = false;
    window.setTimeout(() => setJustLogged(false), 2500);
  };

  const handleLogQuickSession = () => {
    setRunning(false);
    void handleFinishSession(durationMin);
    setSecondsLeft(durationMin * 60);
  };

  const handleNoteFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!authUserId) {
      setNoteError('Sign in required to attach private study note files.');
      return;
    }

    setNoteError(null);
    setNoteNotice(null);
    setNoteUploading(true);
    const uploaded: StoredAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      const res = await uploadPrivateFile({
        userId: authUserId,
        featureName: 'study_notes',
        itemId: draftNoteIdRef.current,
        file,
        kind: 'attachment',
      });
      if (!res.ok || !res.attachment) {
        setNoteError(res.error ?? `Failed to upload ${file.name}.`);
        break;
      }
      uploaded.push(res.attachment);
    }
    if (uploaded.length > 0) {
      setNoteAttachments((prev) => [...prev, ...uploaded]);
    }
    setNoteUploading(false);
  };

  const handleRemovePendingNoteAttachment = async (att: StoredAttachment) => {
    setRemovingAttId(att.id);
    setNoteAttachments((prev) => prev.filter((a) => a.id !== att.id));
    if (authUserId) {
      const delRes = await deletePrivateFiles(authUserId, [att.path]);
      if (!delRes.ok && delRes.error) {
        setNoteError(delRes.error);
      }
    }
    setRemovingAttId(null);
  };

  const handleSaveStudyNote = async () => {
    if (!onCreateStudyNote || noteSaving || noteUploading) return;
    const trimmed = sanitizePlainText(sessionNote, 500, true);
    if (!trimmed && noteAttachments.length === 0) {
      setNoteError('Enter a study note or attach a file before saving.');
      return;
    }

    setNoteSaving(true);
    setNoteError(null);
    setNoteNotice(null);

    const res = await onCreateStudyNote({
      id: draftNoteIdRef.current,
      subject,
      content: trimmed || `${subject} Study Attachment`,
      attachments: noteAttachments,
      createdAt: Date.now(),
    });
    setNoteSaving(false);

    if (!res.ok) {
      setNoteError(res.error ?? 'Failed to save study note.');
      setNoteAttachments([]);
      draftNoteIdRef.current = `note-${Date.now().toString(36)}`;
      return;
    }

    setSessionNote('');
    setNoteAttachments([]);
    draftNoteIdRef.current = `note-${Date.now().toString(36)}`;
    setNoteNotice(res.error ?? 'Study note saved to Supabase.');
    window.setTimeout(() => setNoteNotice(null), 3000);
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const visibleChapters = NEET_CHAPTERS.filter(
    (ch) => chapterFilter === 'All' || ch.subject === chapterFilter
  );

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="Study Workspace"
        subtitle="NEET chapters & distraction-free timer"
        showBack={showBack}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Workspace Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Study workspace mode"
              className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={workspaceMode === 'chapters'}
                onClick={() => setWorkspaceMode('chapters')}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                  workspaceMode === 'chapters'
                    ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>NCERT Chapters</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={workspaceMode === 'timer'}
                onClick={() => setWorkspaceMode('timer')}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                  workspaceMode === 'timer'
                    ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>Focus Timer</span>
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              {revisedChapterIds.length}/{NEET_CHAPTERS.length} chapters revised · {completedSessions} sessions
            </p>
          </div>

          {workspaceMode === 'chapters' ? (
            <div className="space-y-5">
              {/* Subject Filter */}
              <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto self-start w-full sm:w-auto sm:inline-flex">
                {(['All', 'Physics', 'Chemistry', 'Biology'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setChapterFilter(item)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      chapterFilter === item
                        ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>

              {/* Chapter Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleChapters.map((chapter) => {
                  const isRevised = revisedChapterIds.includes(chapter.id);
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      onClick={() => onOpenChapter(chapter.id)}
                      className="group text-left rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-indigo-600 dark:text-indigo-400">
                              {chapter.subject}
                            </span>{' '}
                            · {chapter.ncertUnit} · {chapter.estimatedMinutes}m
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors shrink-0" />
                        </div>

                        <h2 className="mt-2.5 font-display text-lg font-bold text-slate-950 dark:text-white">
                          {chapter.title}
                        </h2>
                        <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                          {chapter.keyTakeaways[0]}
                        </p>
                      </div>

                      <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-4">
                        <div className="flex-1">
                          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              style={{ width: isRevised ? '100%' : '0%' }}
                              className="h-full rounded-full breakloop-gradient-bg"
                            />
                          </div>
                        </div>
                        <span className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {isRevised ? 'Revised' : `${chapter.flashcards.length} flashcards`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    {SUBJECTS.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setSubject(item)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                          subject === item
                            ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    {DURATIONS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => selectDuration(d)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-mono tabular-nums font-medium transition-all cursor-pointer ${
                          durationMin === d
                            ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {d}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="my-10 text-center">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {subject} · {durationMin} min block
                  </p>
                  <p className="mt-2 font-display text-6xl sm:text-7xl font-extrabold tracking-tight tabular-nums text-slate-950 dark:text-white">
                    {formattedTime}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setRunning((prev) => !prev)}
                    className="min-h-[48px] px-7 py-3 rounded-2xl breakloop-gradient-bg text-white font-medium text-sm inline-flex items-center gap-2 shadow-[0_14px_30px_-10px_rgba(79,70,229,0.45)] hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {running ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>Start Focus</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => selectDuration(durationMin)}
                    className="min-h-[48px] px-5 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-sm inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogQuickSession}
                    className="min-h-[48px] px-5 py-3 rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-medium text-sm inline-flex items-center gap-2 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/70 transition-colors cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{justLogged ? 'Session Logged' : 'Complete & Log'}</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
                <div className="space-y-3">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Session Intention &amp; Study Notes
                  </p>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={sessionNote}
                    onChange={(e) => setSessionNote(e.target.value)}
                    placeholder="e.g. Solve 25 Electrostatics PYQs without checking solutions..."
                    className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70 resize-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      ref={noteFileInputRef}
                      type="file"
                      multiple
                      accept={ATTACHMENT_ACCEPT}
                      onChange={(e) => void handleNoteFilesSelected(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={noteUploading || noteSaving || !authUserId}
                      onClick={() => noteFileInputRef.current?.click()}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {noteUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Paperclip className="w-3.5 h-3.5" />
                      )}
                      <span>{noteUploading ? 'Uploading...' : 'Attach Note File'}</span>
                    </button>

                    {onCreateStudyNote && (
                      <button
                        type="button"
                        disabled={noteSaving || noteUploading}
                        onClick={() => void handleSaveStudyNote()}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl breakloop-gradient-bg text-white text-xs font-medium hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
                      >
                        {noteSaving ? 'Saving...' : 'Save Note'}
                      </button>
                    )}
                  </div>

                  <PrivateAttachmentList
                    attachments={noteAttachments}
                    onRemove={(att) => void handleRemovePendingNoteAttachment(att)}
                    removingId={removingAttId}
                    compact
                  />

                  {noteError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{noteError}</p>
                  )}
                  {noteNotice && (
                    <p className="text-xs text-indigo-600 dark:text-indigo-400">{noteNotice}</p>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                  <span className="text-sm text-slate-600 dark:text-slate-300">
                    Completed sessions
                  </span>
                  <span className="font-display text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                    {completedSessions}
                  </span>
                </div>

                {studyNotes.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Saved study notes ({studyNotes.length})
                    </p>
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                      {studyNotes.map((note) => (
                        <div
                          key={note.id}
                          className="rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0B0F1A]/70 p-2.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                {note.subject}
                              </span>
                              <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                                {note.content}
                              </p>
                            </div>
                            {onDeleteStudyNote && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const err = await onDeleteStudyNote(note);
                                  if (err) setNoteError(err);
                                }}
                                aria-label="Delete study note"
                                className="p-1 rounded-md text-slate-400 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <PrivateAttachmentList
                            attachments={note.attachments}
                            onRemove={
                              onRemoveStudyNoteAttachment
                                ? async (att) => {
                                    setRemovingAttId(att.id);
                                    const err = await onRemoveStudyNoteAttachment(note, att);
                                    if (err) setNoteError(err);
                                    setRemovingAttId(null);
                                  }
                                : undefined
                            }
                            removingId={removingAttId}
                            compact
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
