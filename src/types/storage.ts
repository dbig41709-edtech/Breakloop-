export type StorageFeatureName =
  | 'profile'
  | 'community'
  | 'support'
  | 'weekly_tasks'
  | 'backlog_items'
  | 'study_notes';

export type StorageUploadKind = 'avatar' | 'attachment';

export interface StoredAttachment {
  id: string;
  path: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
}
