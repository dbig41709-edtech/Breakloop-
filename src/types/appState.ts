import { NeetSubject } from './community';
import type { StoredAttachment } from './storage';

export type AppThemeAccent = 'blue-violet' | 'cobalt' | 'indigo';
export type AppLanguage = 'English' | 'English (India)' | 'Hinglish';

export type MainTab =
  | 'home'
  | 'study'
  | 'flashcards'
  | 'planner'
  | 'leaderboard'
  | 'community'
  | 'progress'
  | 'questions';

export type ScreenRoute =
  | { name: 'home' }
  | { name: 'study' }
  | { name: 'flashcards' }
  | { name: 'flashcard-deck'; deckId: string; mode: 'deck' | 'revision' }
  | { name: 'planner' }
  | { name: 'leaderboard' }
  | { name: 'leaderboard-rules' }
  | { name: 'community' }
  | { name: 'progress' }
  | { name: 'questions' }
  | {
      name: 'settings';
      subsection?: 'profile' | 'appearance' | 'notifications' | 'leaderboard' | 'privacy' | 'help';
    }
  | { name: 'chapter-study'; chapterId: string }
  | { name: 'community-thread'; postId: string };

export interface FlashcardItem {
  id: string;
  prompt: string;
  answer: string;
}

export interface StudyChapter {
  id: string;
  subject: Exclude<NeetSubject, 'Strategy'>;
  title: string;
  ncertUnit: string;
  estimatedMinutes: number;
  masteryPercent: number;
  keyTakeaways: string[];
  flashcards: FlashcardItem[];
}

export interface DailyStudyPoint {
  day: string;
  hours: number;
  mcqs: number;
}

export interface StudentProfile {
  name: string;
  nickname: string;
  avatarPalette: number;
  avatarPattern: number;
  avatarPath?: string;
  targetYear: string;
  focusSubject: NeetSubject;
  dailyHoursGoal: number;
  dailyMcqGoal: number;
  completedHoursToday: number;
  completedMcqsToday: number;
  completedSessions: number;
  streakDays: number;
  revisedChapterIds: string[];
}

export interface NotificationPrefs {
  studyReminders: boolean;
  communityReplies: boolean;
  mockReviewNudges: boolean;
  quietFocusHours: boolean;
}

export interface PrivacyPrefs {
  keepCommunityAnonymous: boolean;
  hideActivityStatus: boolean;
  allowDiagnostics: boolean;
}

export interface AppSettingsState {
  themeAccent: AppThemeAccent;
  language: AppLanguage;
  notifications: NotificationPrefs;
  privacy: PrivacyPrefs;
}

export interface SupportSubmission {
  id: string;
  type: 'problem' | 'feedback';
  subject: string;
  message: string;
  createdAt: number;
  attachments?: StoredAttachment[];
}

export interface StudyNoteItem {
  id: string;
  subject: NeetSubject;
  content: string;
  attachments: StoredAttachment[];
  createdAt: number;
}

export interface StudySessionRecord {
  id: string;
  userId: string;
  sessionId: string;
  subject: NeetSubject;
  chapterId?: string;
  chapterTitle?: string;
  durationMinutes: number;
  startedAt: string;
  endedAt: string;
  sessionType: 'focus' | 'chapter_recall' | 'quick_log' | 'revision';
  notes?: string;
  createdAt: string;
}

export type ChapterStatus = 'not_started' | 'in_progress' | 'completed';

export interface ChapterProgressRecord {
  id: string;
  userId: string;
  chapterId: string;
  subject: Exclude<NeetSubject, 'Strategy'>;
  status: ChapterStatus;
  revisionCount: number;
  lastRevisedAt?: string;
  notes?: string;
}

export interface RealSyllabusStats {
  totalChapters: number;
  completedChapters: number;
  inProgressChapters: number;
  notStartedChapters: number;
  completionPct: number;
  bySubject: Record<
    Exclude<NeetSubject, 'Strategy'>,
    {
      total: number;
      completed: number;
      inProgress: number;
      notStarted: number;
      revised: number;
      completionPct: number;
      masteryPct: number;
    }
  >;
}

export interface RealActivityDay {
  date: string; // YYYY-MM-DD
  dayLabel: string; // Mon, Tue, etc.
  hours: number;
  mcqs: number;
  tasksCompleted: number;
  sessionsCount: number;
}

export const DEFAULT_PROFILE: StudentProfile = {
  name: 'NEET Aspirant',
  nickname: 'FocusedLearner',
  avatarPalette: 1,
  avatarPattern: 0,
  targetYear: 'NEET 2027',
  focusSubject: 'Physics',
  dailyHoursGoal: 6,
  dailyMcqGoal: 90,
  completedHoursToday: 0,
  completedMcqsToday: 0,
  completedSessions: 0,
  streakDays: 0,
  revisedChapterIds: [],
};

export const DEFAULT_SETTINGS: AppSettingsState = {
  themeAccent: 'blue-violet',
  language: 'English',
  notifications: {
    studyReminders: true,
    communityReplies: true,
    mockReviewNudges: true,
    quietFocusHours: false,
  },
  privacy: {
    keepCommunityAnonymous: true,
    hideActivityStatus: false,
    allowDiagnostics: false,
  },
};
