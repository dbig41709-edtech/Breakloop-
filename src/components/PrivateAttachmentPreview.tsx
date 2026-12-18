import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Loader2, Trash2 } from 'lucide-react';
import {
  formatFileSize,
  getSignedFileUrl,
  isImageAttachment,
} from '../services/supabaseStorage';
import type { StoredAttachment } from '../types/storage';
import { isSafeHttpUrl } from '../utils/sanitize';

interface PrivateAttachmentItemProps {
  attachment: StoredAttachment;
  onRemove?: (attachment: StoredAttachment) => void;
  removing?: boolean;
  compact?: boolean;
}

function PrivateAttachmentItem({
  attachment,
  onRemove,
  removing = false,
  compact = false,
}: PrivateAttachmentItemProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isImg = isImageAttachment(attachment.mimeType, attachment.name);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getSignedFileUrl(attachment.path).then((res) => {
      if (!active) return;
      if (res.ok && res.url && isSafeHttpUrl(res.url)) {
        setSignedUrl(res.url);
      } else {
        setSignedUrl(null);
        setError(res.error ?? 'Private file unavailable');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [attachment.path]);

  return (
    <div
      className={`rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0B0F1A] ${
        compact ? 'px-2.5 py-1.5' : 'p-2.5'
      } flex items-center justify-between gap-2.5`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {isImg ? (
          signedUrl ? (
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700"
              title={`Open ${attachment.name}`}
            >
              <img
                src={signedUrl}
                alt={attachment.name}
                className={`${compact ? 'w-8 h-8' : 'w-11 h-11'} object-cover block`}
              />
            </a>
          ) : (
            <div
              className={`${
                compact ? 'w-8 h-8' : 'w-11 h-11'
              } rounded-lg bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center shrink-0`}
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>
          )
        ) : (
          <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
          </div>
        )}

        <div className="min-w-0">
          {signedUrl ? (
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 inline-flex items-center gap-1 max-w-full truncate"
            >
              <span className="truncate">{attachment.name}</span>
              <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
            </a>
          ) : (
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
              {attachment.name}
            </p>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {error ? error : formatFileSize(attachment.size)}
          </p>
        </div>
      </div>

      {onRemove && (
        <button
          type="button"
          disabled={removing}
          onClick={() => onRemove(attachment)}
          aria-label={`Remove ${attachment.name}`}
          className="min-h-[30px] min-w-[30px] rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          {removing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
        </button>
      )}
    </div>
  );
}

interface PrivateAttachmentListProps {
  attachments?: StoredAttachment[];
  onRemove?: (attachment: StoredAttachment) => void;
  removingId?: string | null;
  compact?: boolean;
}

export function PrivateAttachmentList({
  attachments,
  onRemove,
  removingId = null,
  compact = false,
}: PrivateAttachmentListProps) {
  if (!attachments || attachments.length === 0) return null;

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {attachments.map((att) => (
        <PrivateAttachmentItem
          key={att.id || att.path}
          attachment={att}
          onRemove={onRemove}
          removing={removingId === att.id}
          compact={compact}
        />
      ))}
    </div>
  );
}
