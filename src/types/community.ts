import type { StoredAttachment } from './storage';

export type NeetSubject = 'Physics' | 'Chemistry' | 'Biology' | 'Strategy';

export type PostKind = 'Doubt' | 'Discussion' | 'Concept Note';

export interface AnonIdentity {
  id: string;
  handle: string;
  paletteIndex: number;
  patternIndex: number;
}

export interface CommunityReply {
  id: string;
  authorHandle: string;
  authorPalette: number;
  authorPattern: number;
  isCurrentUser?: boolean;
  body: string;
  createdAt: number;
  helpfulCount: number;
  helpfulByMe?: boolean;
  attachments?: StoredAttachment[];
}

export interface CommunityPost {
  id: string;
  subject: NeetSubject;
  topic: string;
  kind: PostKind;
  title: string;
  body: string;
  authorHandle: string;
  authorPalette: number;
  authorPattern: number;
  isCurrentUser?: boolean;
  createdAt: number;
  upvotes: number;
  upvotedByMe?: boolean;
  replies: CommunityReply[];
  attachments?: StoredAttachment[];
}

export type ReportReason =
  | 'Contains personal info'
  | 'Spam or self-promotion'
  | 'Off-topic or disrespectful'
  | 'Inaccurate or misleading answer';
