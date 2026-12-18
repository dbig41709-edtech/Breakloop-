import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronRight,
  Flag,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  ATTACHMENT_ACCEPT,
  deletePrivateFiles,
  uploadPrivateFile,
} from '../services/supabaseStorage';
import {
  AnonIdentity,
  CommunityPost,
  NeetSubject,
  PostKind,
  ReportReason,
} from '../types/community';
import type { StoredAttachment } from '../types/storage';
import { formatRelativeTime, validateAnonymousContent } from '../utils/anonymous';
import { sanitizePlainText } from '../utils/sanitize';
import { AnonAvatar } from './AnonAvatar';
import { PrivateAttachmentList } from './PrivateAttachmentPreview';
import { ScreenHeader } from './ScreenHeader';

interface CommunitySectionProps {
  authUserId?: string;
  identity: AnonIdentity;
  posts: CommunityPost[];
  reportedIds: string[];
  lastReportedNotice: string | null;
  showBack?: boolean;
  onBack?: () => void;
  onOpenSettings: () => void;
  onRefreshIdentity: () => void;
  onCreatePost: (input: {
    id?: string;
    subject: NeetSubject;
    topic: string;
    kind: PostKind;
    title: string;
    body: string;
    attachments?: StoredAttachment[];
  }) => Promise<{ error: string; attachmentsCleared?: boolean } | null>;
  onDeletePost?: (postId: string) => Promise<string | null>;
  onRemovePostAttachment?: (postId: string, att: StoredAttachment) => Promise<string | null>;
  onToggleUpvote: (postId: string) => void;
  onOpenThread: (postId: string) => void;
  onReportPost: (postId: string) => void;
  onUndoReport: (postId: string) => void;
}

const SUBJECT_FILTERS: Array<'All' | NeetSubject> = [
  'All',
  'Physics',
  'Chemistry',
  'Biology',
  'Strategy',
];

const POST_KINDS: PostKind[] = ['Doubt', 'Discussion', 'Concept Note'];

const REPORT_REASONS: ReportReason[] = [
  'Contains personal info',
  'Spam or self-promotion',
  'Off-topic or disrespectful',
  'Inaccurate or misleading answer',
];

export function CommunitySection({
  authUserId,
  identity,
  posts,
  reportedIds,
  lastReportedNotice,
  showBack = false,
  onBack,
  onOpenSettings,
  onRefreshIdentity,
  onCreatePost,
  onDeletePost,
  onRemovePostAttachment,
  onToggleUpvote,
  onOpenThread,
  onReportPost,
  onUndoReport,
}: CommunitySectionProps) {
  const [subjectFilter, setSubjectFilter] = useState<'All' | NeetSubject>('All');
  const [sortBy, setSortBy] = useState<'recent' | 'top'>('recent');
  const [searchQuery, setSearchQuery] = useState('');

  const [composerOpen, setComposerOpen] = useState(false);
  const [newSubject, setNewSubject] = useState<NeetSubject>('Physics');
  const [newKind, setNewKind] = useState<PostKind>('Doubt');
  const [newTopic, setNewTopic] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [composerError, setComposerError] = useState<string | null>(null);
  const [composerSubmitting, setComposerSubmitting] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<StoredAttachment[]>([]);
  const [attachmentUploading, setAttachmentUploading] = useState(false);
  const [removingAttId, setRemovingAttId] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const draftPostIdRef = useRef<string>(`post-${Date.now().toString(36)}`);
  const postFileInputRef = useRef<HTMLInputElement>(null);

  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>('Contains personal info');

  const openComposer = () => {
    setComposerError(null);
    draftPostIdRef.current = `post-${Date.now().toString(36)}`;
    setComposerOpen(true);
  };

  const closeComposer = async () => {
    setComposerOpen(false);
    if (pendingAttachments.length > 0 && authUserId) {
      const orphanPaths = pendingAttachments.map((a) => a.path);
      setPendingAttachments([]);
      await deletePrivateFiles(authUserId, orphanPaths);
    } else {
      setPendingAttachments([]);
    }
    draftPostIdRef.current = `post-${Date.now().toString(36)}`;
  };

  const handleComposerFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!authUserId) {
      setComposerError('Please sign in before uploading attachments.');
      return;
    }

    setComposerError(null);
    setAttachmentUploading(true);
    const uploaded: StoredAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      const res = await uploadPrivateFile({
        userId: authUserId,
        featureName: 'community',
        itemId: draftPostIdRef.current,
        file,
        kind: 'attachment',
      });
      if (!res.ok || !res.attachment) {
        setComposerError(res.error ?? `Failed to upload ${file.name}.`);
        break;
      }
      uploaded.push(res.attachment);
    }
    if (uploaded.length > 0) {
      setPendingAttachments((prev) => [...prev, ...uploaded]);
    }
    setAttachmentUploading(false);
  };

  const handleRemovePendingAttachment = async (att: StoredAttachment) => {
    setRemovingAttId(att.id);
    setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id));
    if (authUserId) {
      const delRes = await deletePrivateFiles(authUserId, [att.path]);
      if (!delRes.ok && delRes.error) {
        setComposerError(delRes.error);
      }
    }
    setRemovingAttId(null);
  };

  const handleRemoveSavedPostAttachment = async (postId: string, att: StoredAttachment) => {
    if (!onRemovePostAttachment) return;
    setRemovingAttId(att.id);
    setFeedError(null);
    const err = await onRemovePostAttachment(postId, att);
    if (err) setFeedError(err);
    setRemovingAttId(null);
  };

  const handleDeleteOwnPost = async (postId: string) => {
    if (!onDeletePost) return;
    setFeedError(null);
    const err = await onDeletePost(postId);
    if (err) setFeedError(err);
  };

  const handleComposerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (composerSubmitting || attachmentUploading) return;
    setComposerError(null);

    const cleanTitle = sanitizePlainText(newTitle, 140);
    const titleCheck = validateAnonymousContent(cleanTitle);
    if (!titleCheck.ok) {
      setComposerError(titleCheck.reason ?? 'Please check your question title.');
      return;
    }
    if (cleanTitle.length < 8) {
      setComposerError('Please enter a descriptive title (at least 8 characters).');
      return;
    }

    const cleanBody = sanitizePlainText(newBody, 900, true);
    const bodyCheck = validateAnonymousContent(cleanBody);
    if (!bodyCheck.ok) {
      setComposerError(bodyCheck.reason ?? 'Please check your message details.');
      return;
    }

    const topicText = sanitizePlainText(newTopic, 50) || `${newSubject} General`;
    const topicCheck = validateAnonymousContent(topicText);
    if (!topicCheck.ok) {
      setComposerError(topicCheck.reason ?? 'Please check your chapter/topic name.');
      return;
    }

    setComposerSubmitting(true);
    const res = await onCreatePost({
      id: draftPostIdRef.current,
      subject: newSubject,
      topic: topicText,
      kind: newKind,
      title: cleanTitle,
      body: cleanBody,
      attachments: pendingAttachments,
    });
    setComposerSubmitting(false);

    if (res) {
      setComposerError(res.error);
      if (res.attachmentsCleared) {
        setPendingAttachments([]);
        draftPostIdRef.current = `post-${Date.now().toString(36)}`;
      }
      return;
    }

    setNewTitle('');
    setNewTopic('');
    setNewBody('');
    setPendingAttachments([]);
    draftPostIdRef.current = `post-${Date.now().toString(36)}`;
    setComposerOpen(false);
    setSubjectFilter('All');
    setSortBy('recent');
  };

  const handleConfirmReport = () => {
    if (!reportTargetId) return;
    onReportPost(reportTargetId);
    setReportTargetId(null);
  };

  const filteredPosts = useMemo(() => {
    const q = sanitizePlainText(searchQuery, 120).toLowerCase();
    return posts
      .filter((post) => !reportedIds.includes(post.id))
      .filter((post) => subjectFilter === 'All' || post.subject === subjectFilter)
      .filter((post) => {
        if (!q) return true;
        return (
          post.title.toLowerCase().includes(q) ||
          post.body.toLowerCase().includes(q) ||
          post.topic.toLowerCase().includes(q) ||
          post.subject.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'top') return b.upvotes - a.upvotes;
        return b.createdAt - a.createdAt;
      });
  }, [posts, reportedIds, subjectFilter, searchQuery, sortBy]);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title="NEET Community"
        subtitle="Anonymous peer doubts & discussions"
        showBack={showBack}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        rightSlot={
          <button
            type="button"
            onClick={openComposer}
            className="min-h-[40px] px-3.5 py-2 rounded-xl breakloop-gradient-bg text-white text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ask Doubt</span>
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Anonymous Identity & Privacy Strip */}
          <section className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <AnonAvatar
                paletteIndex={identity.paletteIndex}
                patternIndex={identity.patternIndex}
                size={42}
                label={`Your anonymous avatar for ${identity.handle}`}
              />
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white">
                  <span>{identity.handle}</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                    Anonymous Alias
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>No real name, email, or phone is ever visible to peers</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefreshIdentity}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New Alias</span>
            </button>
          </section>

          {/* Search, Subject Filters & Sort Controls */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Filter NEET discussions by subject"
              className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 overflow-x-auto"
            >
              {SUBJECT_FILTERS.map((subject) => {
                const active = subjectFilter === subject;
                return (
                  <button
                    key={subject}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSubjectFilter(subject)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {subject}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doubts, chapters..."
                  aria-label="Search NEET community discussions"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-2xl bg-white dark:bg-[#111726] border border-slate-200/90 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setSortBy('recent')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    sortBy === 'recent'
                      ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Recent
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('top')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    sortBy === 'top'
                      ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Most Helpful
                </button>
              </div>
            </div>
          </section>

          {/* Report Undo Banner */}
          {lastReportedNotice && (
            <div className="rounded-2xl bg-white dark:bg-[#111726] border border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm">
              <span className="text-slate-600 dark:text-slate-300">
                Post reported and hidden from your feed.
              </span>
              <button
                type="button"
                onClick={() => onUndoReport(lastReportedNotice)}
                className="min-h-[36px] px-3 py-1 rounded-xl text-indigo-600 dark:text-indigo-400 font-medium inline-flex items-center gap-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
            </div>
          )}

          {feedError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
              {feedError}
            </div>
          )}

          {/* Discussion Feed */}
          <section className="space-y-4">
            {filteredPosts.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-8 sm:p-10 text-center">
                <p className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  No discussions match your filter yet.
                </p>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Try clearing your search or start an anonymous NEET question for peers to help.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSubjectFilter('All');
                      setSearchQuery('');
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                  >
                    Reset Filters
                  </button>
                  <button
                    type="button"
                    onClick={openComposer}
                    className="min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    Ask a Doubt
                  </button>
                </div>
              </div>
            ) : (
              filteredPosts.map((post) => (
                <article
                  key={post.id}
                  className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AnonAvatar
                        paletteIndex={post.authorPalette}
                        patternIndex={post.authorPattern}
                        size={38}
                        label={`Avatar for ${post.authorHandle}`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white truncate">
                          <span className="truncate">{post.authorHandle}</span>
                          {post.isCurrentUser && (
                            <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-indigo-600 dark:text-indigo-400">
                            {post.subject}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{post.topic}</span>
                          <span aria-hidden="true">·</span>
                          <span>{post.kind}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(post.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {post.isCurrentUser && onDeletePost && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteOwnPost(post.id)}
                          aria-label={`Delete post ${post.title}`}
                          className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl text-xs font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setReportTargetId(post.id)}
                        aria-label={`Report post ${post.title}`}
                        className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Report</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenThread(post.id)}
                    className="mt-4 w-full text-left group cursor-pointer"
                  >
                    <h2 className="font-display text-lg sm:text-[19px] font-bold tracking-[-0.015em] text-slate-950 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-snug">
                      {post.title}
                    </h2>
                    <p className="mt-2 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
                      {post.body}
                    </p>
                  </button>

                  {post.attachments && post.attachments.length > 0 && (
                    <div className="mt-3">
                      <PrivateAttachmentList
                        attachments={post.attachments}
                        onRemove={
                          post.isCurrentUser && onRemovePostAttachment
                            ? (att) => void handleRemoveSavedPostAttachment(post.id, att)
                            : undefined
                        }
                        removingId={removingAttId}
                        compact
                      />
                    </div>
                  )}

                  <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        aria-pressed={Boolean(post.upvotedByMe)}
                        onClick={() => onToggleUpvote(post.id)}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                          post.upvotedByMe
                            ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        <span>Helpful</span>
                        <span>{post.upvotes}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenThread(post.id)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>
                          {post.replies.length}{' '}
                          {post.replies.length === 1 ? 'Reply' : 'Replies'}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenThread(post.id)}
                      className="min-h-[36px] inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <span>Open thread</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        </div>
      </div>

      {/* Ask a Doubt Modal / Bottom Sheet */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ask-doubt-title"
          onClick={() => void closeComposer()}
        >
          <div
            className="w-full sm:max-w-lg bg-white dark:bg-[#111726] border-t sm:border border-slate-200/90 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 sm:p-7 shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <AnonAvatar
                  paletteIndex={identity.paletteIndex}
                  patternIndex={identity.patternIndex}
                  size={36}
                />
                <div>
                  <h2
                    id="ask-doubt-title"
                    className="font-display text-xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white"
                  >
                    Ask Anonymously
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Posting as {identity.handle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void closeComposer()}
                aria-label="Close question composer"
                className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-2xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleComposerSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  NEET Subject
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['Physics', 'Chemistry', 'Biology', 'Strategy'] as NeetSubject[]).map(
                    (subj) => (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => setNewSubject(subj)}
                        className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                          newSubject === subj
                            ? 'border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        {subj}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="neet-topic"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Chapter or Topic
                  </label>
                  <input
                    id="neet-topic"
                    type="text"
                    maxLength={50}
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    placeholder="e.g. Rotational Motion"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Post Type
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    {POST_KINDS.map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setNewKind(kind)}
                        className={`min-h-[36px] px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer truncate ${
                          newKind === kind
                            ? 'bg-white dark:bg-[#182135] text-slate-950 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {kind === 'Concept Note' ? 'Note' : kind}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="neet-title"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Question or Discussion Title
                </label>
                <input
                  id="neet-title"
                  type="text"
                  required
                  maxLength={140}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="What concept or question are you stuck on?"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="neet-body"
                    className="text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Details
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {newBody.length}/900
                  </span>
                </div>
                <textarea
                  id="neet-body"
                  required
                  rows={4}
                  maxLength={900}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Explain what you already tried or which NCERT statement feels confusing..."
                  className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70 resize-none"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    ref={postFileInputRef}
                    type="file"
                    multiple
                    accept={ATTACHMENT_ACCEPT}
                    onChange={(e) => void handleComposerFilesSelected(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={attachmentUploading || composerSubmitting || !authUserId}
                    onClick={() => postFileInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {attachmentUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Paperclip className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {attachmentUploading ? 'Uploading...' : 'Attach Image / PDF'}
                    </span>
                  </button>
                  <span className="text-[11px] text-slate-400">
                    Max 5 MB · Stored privately
                  </span>
                </div>

                <PrivateAttachmentList
                  attachments={pendingAttachments}
                  onRemove={(att) => void handleRemovePendingAttachment(att)}
                  removingId={removingAttId}
                  compact
                />
              </div>

              {composerError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {composerError}
                </p>
              )}

              <div className="pt-2 flex flex-col sm:flex-row gap-3">
                <button
                  type="submit"
                  disabled={composerSubmitting || attachmentUploading}
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl breakloop-gradient-bg text-white font-medium text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
                >
                  <span>{composerSubmitting ? 'Publishing...' : 'Post Anonymously'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void closeComposer()}
                  className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-sm hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Content Modal */}
      {reportTargetId && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-post-title"
          onClick={() => setReportTargetId(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-[#111726] border-t sm:border border-slate-200/90 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />

            <div className="flex items-center justify-between gap-4">
              <h2
                id="report-post-title"
                className="font-display text-lg font-bold text-slate-950 dark:text-white"
              >
                Report & Hide Post
              </h2>
              <button
                type="button"
                onClick={() => setReportTargetId(null)}
                aria-label="Close report dialog"
                className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-2xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Help keep BreakLoop supportive and distraction-free. Select a reason:
            </p>

            <div className="mt-4 space-y-2">
              {REPORT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setReportReason(reason)}
                  className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-left text-sm font-medium transition-colors cursor-pointer ${
                    reportReason === reason
                      ? 'border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleConfirmReport}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-slate-950 dark:bg-white text-white dark:text-slate-950 font-medium text-sm hover:opacity-90 transition-opacity cursor-pointer"
              >
                Submit Report
              </button>
              <button
                type="button"
                onClick={() => setReportTargetId(null)}
                className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium text-sm cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
