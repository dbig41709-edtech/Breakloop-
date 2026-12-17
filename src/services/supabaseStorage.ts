import { formatSupabaseError } from '../lib/supabaseClient';
import { supabase } from '../supabaseClient.js';
import type {
  StorageFeatureName,
  StorageUploadKind,
  StoredAttachment,
} from '../types/storage';

export const STORAGE_BUCKET = 'app-files';

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';
export const ATTACHMENT_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain';

const AVATAR_MIME_TO_EXT: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/gif': ['gif'],
};

const ATTACHMENT_MIME_TO_EXT: Record<string, string[]> = {
  ...AVATAR_MIME_TO_EXT,
  'application/pdf': ['pdf'],
  'text/plain': ['txt'],
};

export interface UploadFileResult {
  ok: boolean;
  attachment?: StoredAttachment;
  error?: string;
}

export interface SignedUrlResult {
  ok: boolean;
  url?: string;
  error?: string;
}

export interface DeleteFilesResult {
  ok: boolean;
  deletedPaths: string[];
  error?: string;
}

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizePathSegment(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.length > 0 ? cleaned.slice(0, 80) : fallback;
}

function sanitizeDisplayFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'file';
  const cleaned = base.replace(/[^\w.\- ()]/g, '_').trim();
  return cleaned.slice(0, 120) || 'file';
}

function getFileExtension(file: File): string {
  const nameExt = file.name.includes('.')
    ? file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? ''
    : '';
  if (nameExt) return nameExt;
  if (file.type === 'image/jpeg') return 'jpg';
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  if (file.type === 'image/gif') return 'gif';
  if (file.type === 'application/pdf') return 'pdf';
  if (file.type === 'text/plain') return 'txt';
  return '';
}

export function validateStorageFile(
  file: File,
  kind: StorageUploadKind
): { ok: true; extension: string; mimeType: string } | { ok: false; error: string } {
  if (!file || typeof file.size !== 'number') {
    return { ok: false, error: 'Invalid file selected.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'Selected file is empty.' };
  }

  const maxBytes = kind === 'avatar' ? AVATAR_MAX_BYTES : ATTACHMENT_MAX_BYTES;
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `File "${sanitizeDisplayFileName(file.name)}" exceeds the ${maxMb} MB limit.`,
    };
  }

  const mimeMap = kind === 'avatar' ? AVATAR_MIME_TO_EXT : ATTACHMENT_MIME_TO_EXT;
  const mimeType = (file.type || '').toLowerCase();
  const ext = getFileExtension(file);

  const allowedExtensions = mimeMap[mimeType];
  if (!allowedExtensions) {
    return {
      ok: false,
      error:
        kind === 'avatar'
          ? 'Unsupported avatar format. Please select a JPG, PNG, WebP, or GIF image.'
          : 'Unsupported file type. Allowed formats: JPG, PNG, WebP, GIF, PDF, and TXT.',
    };
  }

  const finalExt = allowedExtensions.includes(ext) ? ext : allowedExtensions[0];
  return { ok: true, extension: finalExt, mimeType };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isImageAttachment(mimeType: string, name?: string): boolean {
  if (mimeType.toLowerCase().startsWith('image/')) return true;
  if (!name) return false;
  return /\.(png|jpe?g|webp|gif)$/i.test(name);
}

export function clearSignedUrlCache(path?: string): void {
  if (!path) {
    signedUrlCache.clear();
    return;
  }
  signedUrlCache.delete(path);
}

async function resolveVerifiedUserId(expectedUserId?: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.id) return null;
    if (expectedUserId && data.user.id !== expectedUserId) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

export async function uploadPrivateFile(params: {
  userId: string;
  featureName: StorageFeatureName;
  itemId: string;
  file: File;
  kind?: StorageUploadKind;
}): Promise<UploadFileResult> {
  const kind = params.kind ?? 'attachment';
  const validation = validateStorageFile(params.file, kind);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const verifiedUserId = await resolveVerifiedUserId(params.userId);
  if (!verifiedUserId) {
    return {
      ok: false,
      error: 'Please sign in with an active Supabase session before uploading files.',
    };
  }

  const safeFeature = sanitizePathSegment(params.featureName, 'files');
  const safeItemId = sanitizePathSegment(params.itemId, 'item');
  const fileUuid = generateUuid();
  const storagePath = `${verifiedUserId}/${safeFeature}/${safeItemId}/${fileUuid}.${validation.extension}`;

  if (!storagePath.startsWith(`${verifiedUserId}/`) || storagePath.includes('..')) {
    return { ok: false, error: 'Invalid upload destination path.' };
  }

  try {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, params.file, {
        cacheControl: '3600',
        upsert: false,
        contentType: validation.mimeType,
      });

    if (error) {
      return {
        ok: false,
        error: formatSupabaseError(error, 'Failed to upload file to private storage.'),
      };
    }

    const finalPath = data?.path || storagePath;
    if (!finalPath.startsWith(`${verifiedUserId}/`)) {
      await supabase.storage.from(STORAGE_BUCKET).remove([finalPath]);
      return { ok: false, error: 'Uploaded path failed user folder verification.' };
    }

    return {
      ok: true,
      attachment: {
        id: fileUuid,
        path: finalPath,
        name: sanitizeDisplayFileName(params.file.name),
        mimeType: validation.mimeType,
        size: params.file.size,
        createdAt: Date.now(),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: formatSupabaseError(err, 'Network error uploading file.'),
    };
  }
}

export async function getSignedFileUrl(
  path: string,
  expiresInSeconds = 3600
): Promise<SignedUrlResult> {
  const trimmed = (path || '').trim();
  if (!trimmed || trimmed.includes('..') || /^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: 'Invalid private storage file path.' };
  }

  const verifiedUserId = await resolveVerifiedUserId();
  if (!verifiedUserId) {
    return { ok: false, error: 'Sign in required to view private files.' };
  }

  if (!trimmed.startsWith(`${verifiedUserId}/`)) {
    return { ok: false, error: 'Access restricted to your own uploaded files.' };
  }

  const cached = signedUrlCache.get(trimmed);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return { ok: true, url: cached.url };
  }

  try {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(trimmed, expiresInSeconds);

    if (error || !data?.signedUrl) {
      return {
        ok: false,
        error: formatSupabaseError(error, 'Could not generate signed URL for private file.'),
      };
    }

    signedUrlCache.set(trimmed, {
      url: data.signedUrl,
      expiresAt: Date.now() + expiresInSeconds * 1000,
    });

    return { ok: true, url: data.signedUrl };
  } catch (err) {
    return {
      ok: false,
      error: formatSupabaseError(err, 'Network error generating signed file URL.'),
    };
  }
}

export async function deletePrivateFiles(
  userId: string,
  paths: string[]
): Promise<DeleteFilesResult> {
  const cleanPaths = Array.from(
    new Set(
      paths
        .map((p) => (typeof p === 'string' ? p.trim() : ''))
        .filter((p) => Boolean(p) && !p.includes('..'))
    )
  );

  if (cleanPaths.length === 0) {
    return { ok: true, deletedPaths: [] };
  }

  const verifiedUserId = await resolveVerifiedUserId(userId);
  if (!verifiedUserId) {
    return {
      ok: false,
      deletedPaths: [],
      error: 'Active user session required to delete storage files.',
    };
  }

  const ownedPaths = cleanPaths.filter((p) => p.startsWith(`${verifiedUserId}/`));
  if (ownedPaths.length === 0) {
    return {
      ok: false,
      deletedPaths: [],
      error: 'Cannot delete files outside your own user folder.',
    };
  }

  try {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(ownedPaths);
    if (error) {
      return {
        ok: false,
        deletedPaths: [],
        error: formatSupabaseError(error, 'Failed to remove file from Supabase Storage.'),
      };
    }
    for (const p of ownedPaths) {
      clearSignedUrlCache(p);
    }
    return { ok: true, deletedPaths: ownedPaths };
  } catch (err) {
    return {
      ok: false,
      deletedPaths: [],
      error: formatSupabaseError(err, 'Network error deleting file from Storage.'),
    };
  }
}
