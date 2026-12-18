import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import {
  ArrowUp,
  Flag,
  Loader2,
  MessageSquare,
  Paperclip,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ATTACHMENT_ACCEPT,
  deletePrivateFiles,
  uploadPrivateFile,
} from '../services/supabaseStorage';
import { AnonIdentity, CommunityPost } from '../types/community';
import type { StoredAttachment } from '../types/storage';
import { formatRelativeTime } from '../utils/anonymous';
import { sanitizePlainText } from '../utils/sanitize';
import { AnonAvatar } from './AnonAvatar';
import { PrivateAttachmentList } from './PrivateAttachmentPreview';
import { ScreenHeader } from './ScreenHeader';

interface CommunityThreadScreenProps {
  authUserId?: string;
  post: CommunityPost | undefined;
  identity: AnonIdentity;
  onBack: () => void;
  onOpenSettings: () => void;
  onToggleUpvote: (postId: string) => void;
  onToggleReplyHelpful: (postId: string, replyId: string) => void;
  onSubmitReply: (
    postId: string,
    body: string,
    attachments?: StoredAttachment[]
  ) => Promise<{ error: string; attachmentsCleared?: boolean } | null>;
  onDeletePost?: (postId: string) => Promise<string | null>;
  onRemovePostAttachment?: (postId: string, att: StoredAttachment) => Promise<string | null>;
  onDeleteReply?: (postId: string, replyId: string) => Promise<string | null>;
  onRemoveReplyAttachment?: (
    postId: string,
    replyId: string,
    att: StoredAttachment
  ) => Promise<string | null>;
  onReportPost: (postId: string) => void;
}

export function CommunityThreadScreen({
  authUserId,
  post,
  identity,
  onBack,
  onOpenSettings,
  onToggleUpvote,
  onToggleReplyHelpful,
  onSubmitReply,
  onDeletePost,
  onRemovePostAttachment,
  onDeleteReply,
  onRemoveReplyAttachment,
  onReportPost,
}: CommunityThreadScreenProps) {
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyAttachments, setReplyAttachments] = useState<StoredAttachment[]>([]);
  const [replyUploading, setReplyUploading] = useState(false);
  const [removingAttId, setRemovingAttId] = useState<string | null>(null);
  const replyFileInputRef = useRef<HTMLInputElement>(null);

  if (!post) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <ScreenHeader
          title="Discussion Thread"
          showBack
          onBack={onBack}
          onOpenSettings={onOpenSettings}
        />
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <p className="font-display text-lg font-bold text-slate-950 dark:text-white">
            Thread is no longer visible.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-medium cursor-pointer"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  const handleReplyFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!authUserId) {
      setReplyError('Please sign in before uploading attachments.');
      return;
    }

    setReplyError(null);
    setReplyUploading(true);
    const uploaded: StoredAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      const res = await uploadPrivateFile({
        userId: authUserId,
        featureName: 'community',
        itemId: post.id,
        file,
        kind: 'attachment',
      });
      if (!res.ok || !res.attachment) {
        setReplyError(res.error ?? `Failed to upload ${file.name}.`);
        break;
      }
      uploaded.push(res.attachment);
    }
    if (uploaded.length > 0) {
      setReplyAttachments((prev) => [...prev, ...uploaded]);
    }
    setReplyUploading(false);
  };

  const handleRemovePendingReplyAttachment = async (att: StoredAttachment) => {
    setRemovingAttId(att.id);
    setReplyAttachments((prev) => prev.filter((item) => item.id !== att.id));
    if (authUserId) {
      const delRes = await deletePrivateFiles(authUserId, [att.path]);
      if (!delRes.ok && delRes.error) {
        setReplyError(delRes.error);
      }
    }
    setRemovingAttId(null);
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (replySubmitting || replyUploading) return;
    const cleanReply = sanitizePlainText(replyText, 600, true);
    setReplySubmitting(true);
    const res = await onSubmitReply(post.id, cleanReply, replyAttachments);
    setReplySubmitting(false);
    if (res) {
      setReplyError(res.error);
      if (res.attachmentsCleared) {
        setReplyAttachments([]);
      }
      return;
    }
    setReplyError(null);
    setReplyText('');
    setReplyAttachments([]);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ScreenHeader
        title={`${post.subject} · ${post.topic}`}
        subtitle={`Posted anonymously by ${post.authorHandle}`}
        showBack
        onBack={onBack}
        onOpenSettings={onOpenSettings}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-24 lg:pb-10">
          {/* Full Question Card */}
          <article className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AnonAvatar
                  paletteIndex={post.authorPalette}
                  patternIndex={post.authorPattern}
                  size={40}
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                    {post.authorHandle} {post.isCurrentUser ? '(You)' : ''}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-indigo-600 dark:text-indigo-400">
                      {post.subject}
                    </span>{' '}
                    · {post.topic} · {post.kind} · {formatRelativeTime(post.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {post.isCurrentUser && onDeletePost && (
                  <button
                    type="button"
                    onClick={() => void onDeletePost(post.id)}
                    aria-label="Delete post"
                    className="min-h-[40px] px-2.5 rounded-xl text-xs font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onReportPost(post.id);
                    onBack();
                  }}
                  aria-label="Report post"
                  className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Report</span>
                </button>
              </div>
            </div>

            <h2 className="mt-5 font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white leading-snug">
              {post.title}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
              {post.body}
            </p>

            {post.attachments && post.attachments.length > 0 && (
              <div className="mt-4">
                <PrivateAttachmentList
                  attachments={post.attachments}
                  onRemove={
                    post.isCurrentUser && onRemovePostAttachment
                      ? async (att) => {
                          setRemovingAttId(att.id);
                          const err = await onRemovePostAttachment(post.id, att);
                          if (err) setReplyError(err);
                          setRemovingAttId(null);
                        }
                      : undefined
                  }
                  removingId={removingAttId}
                />
              </div>
            )}

            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-3">
              <button
                type="button"
                aria-pressed={Boolean(post.upvotedByMe)}
                onClick={() => onToggleUpvote(post.id)}
                className={`min-h-[40px] px-4 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                  post.upvotedByMe
                    ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>Helpful</span>
                <span>{post.upvotes}</span>
              </button>

              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>
                  {post.replies.length} {post.replies.length === 1 ? 'Reply' : 'Replies'}
                </span>
              </span>
            </div>
          </article>

          {/* Anonymous Reply Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Replying anonymously as {identity.handle}</span>
              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Privacy guard active</span>
              </span>
            </div>

            <textarea
              rows={3}
              maxLength={600}
              value={replyText}
              onChange={(e) => {
                setReplyText(e.target.value);
                if (replyError) setReplyError(null);
              }}
              placeholder="Share a clear explanation, formula, or NCERT insight..."
              className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70 resize-none"
            />

            <PrivateAttachmentList
              attachments={replyAttachments}
              onRemove={(att) => void handleRemovePendingReplyAttachment(att)}
              removingId={removingAttId}
              compact
            />

            {replyError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {replyError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                ref={replyFileInputRef}
                type="file"
                multiple
                accept={ATTACHMENT_ACCEPT}
                onChange={(e) => void handleReplyFilesSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={replyUploading || replySubmitting || !authUserId}
                onClick={() => replyFileInputRef.current?.click()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
              >
                {replyUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5" />
                )}
                <span>{replyUploading ? 'Uploading...' : 'Attach File'}</span>
              </button>

              <button
                type="submit"
                disabled={replySubmitting || replyUploading}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{replySubmitting ? 'Posting...' : 'Post Anonymous Reply'}</span>
              </button>
            </div>
          </form>

          {/* Replies List */}
          <section className="space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-700 dark:text-slate-300 px-1">
              Peer Replies ({post.replies.length})
            </h3>

            {post.replies.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No replies yet. Be the first aspirant to share a helpful explanation above.
              </div>
            ) : (
              post.replies.map((reply) => (
                <div
                  key={reply.id}
                  className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AnonAvatar
                        paletteIndex={reply.authorPalette}
                        patternIndex={reply.authorPattern}
                        size={30}
                      />
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {reply.authorHandle} {reply.isCurrentUser ? '(You)' : ''}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        ·
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {formatRelativeTime(reply.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {reply.isCurrentUser && onDeleteReply && (
                        <button
                          type="button"
                          onClick={() => void onDeleteReply(post.id, reply.id)}
                          aria-label="Delete reply"
                          className="min-h-[36px] px-2 rounded-xl text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-pressed={Boolean(reply.helpfulByMe)}
                        onClick={() => onToggleReplyHelpful(post.id, reply.id)}
                        className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer tabular-nums ${
                          reply.helpfulByMe
                            ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        <span>{reply.helpfulCount}</span>
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {reply.body}
                  </p>

                  {reply.attachments && reply.attachments.length > 0 && (
                    <div className="mt-3">
                      <PrivateAttachmentList
                        attachments={reply.attachments}
                        onRemove={
                          reply.isCurrentUser && onRemoveReplyAttachment
                            ? async (att) => {
                                setRemovingAttId(att.id);
                                const err = await onRemoveReplyAttachment(post.id, reply.id, att);
                                if (err) setReplyError(err);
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
              ))
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
