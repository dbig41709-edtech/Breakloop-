import type { NeetSubject } from './community';
import type { StoredAttachment } from './storage';

export type PlannerSubject = Exclude<NeetSubject, 'Strategy'>;

export type StudyPreferenceMode = 'Balanced' | 'Intensive' | 'Flexible';

export type PlannerSubTab =
  | 'weekly'
  | 'monthly'
  | 'goals'
  | 'backlog'
  | 'revision'
  | 'analytics';

export type PlannerTaskCategory =
  | 'chapter'
  | 'lecture'
  | 'ncert'
  | 'dpp'
  | 'pyq'
  | 'revision'
  | 'mock'
  | 'break';

export type TaskPriority = 'high' | 'medium' | 'low';

export type BacklogKind =
  | 'lectures'
  | 'notes'
  | 'dpp'
  | 'questions'
  | 'revisions'
  | 'ncert';

export type AiPlannerActionType =
  | 'monthly_plan'
  | 'weekly_plan'
  | 'backlog_revision_strategy'
  | 'progress_insights'
  | 'smart_replan';

export interface NeetSyllabusChapter {
  id: string;
  subject: PlannerSubject;
  title: string;
  ncertUnit: string;
  weightage: 'High' | 'Medium';
  recommendedHours: number;
}

export interface PlannerSetupProfile {
  onboardingCompleted: boolean;
  targetExam: 'NEET';
  targetExamDate: string;
  dailyHours: number;
  coachingTiming: string;
  wakeTime: string;
  sleepTime: string;
  syllabusCompletionPct: number;
  completedChapterIds: string[];
  weakSubjects: PlannerSubject[];
  difficultChapterIds: string[];
  lectureBacklogCount: number;
  preferredSessionMinutes: number;
  dailyRevisionGoalMinutes: number;
  dailyMcqGoal: number;
  weeklyMockPreference: string;
  studyPreference: StudyPreferenceMode;
}

export interface PlannerTask {
  id: string;
  title: string;
  subject: NeetSubject;
  category: PlannerTaskCategory;
  date: string; // YYYY-MM-DD
  durationMinutes: number;
  completed: boolean;
  priority: TaskPriority;
  chapterId?: string;
  notes?: string;
  attachments?: StoredAttachment[];
  source: 'ai' | 'local' | 'custom';
}

export interface MonthlyChapterAssignment {
  chapterId: string;
  weekNumber: 1 | 2 | 3 | 4;
  status: 'planned' | 'in-progress' | 'completed';
  targetDate?: string;
}

export interface MonthlyMockPlan {
  id: string;
  title: string;
  date: string;
  syllabusScope: string;
  completed: boolean;
}

export interface MonthlyTargetPlan {
  monthKey: string; // YYYY-MM
  targetChapterCount: number;
  targetMcqs: number;
  targetRevisions: number;
  targetMocks: number;
  weeklyFocusSummary: string[];
  chapterAssignments: MonthlyChapterAssignment[];
  mocks: MonthlyMockPlan[];
  generatedBy: 'gemini' | 'local';
  generatedAt: number;
}

export interface StudyGoalItem {
  id: string;
  kind:
    | 'monthly-chapters'
    | 'weekly-hours'
    | 'questions'
    | 'revisions'
    | 'mocks'
    | 'backlog';
  title: string;
  target: number;
  unit: string;
}

export interface BacklogItem {
  id: string;
  title: string;
  subject: PlannerSubject;
  kind: BacklogKind;
  priority: TaskPriority;
  estimatedMinutes: number;
  dueDate: string;
  chapterId?: string;
  completed: boolean;
  attachments?: StoredAttachment[];
}

export interface RevisionEntry {
  id: string;
  chapterId: string;
  title: string;
  subject: PlannerSubject;
  stage: 1 | 2 | 3; // 1 = 1st revision, 2 = 2nd revision, 3 = subsequent
  nextRevisionDate: string;
  lastRevisedDate?: string;
  isWeakChapter: boolean;
  completedCount: number;
}

export interface AiRecommendationCard {
  id: string;
  actionType: AiPlannerActionType;
  title: string;
  summary: string;
  bullets: string[];
  source: 'gemini' | 'local';
  model?: string;
  createdAt: number;
  monthKey: string;
}

export interface AiUsageRecordRow {
  id: string;
  user_id: string;
  month_key: string;
  action_type: AiPlannerActionType;
  model: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_inr: number;
  fingerprint: string | null;
  cached: boolean;
  created_at: string;
}

export interface AiUsageLedgerSummary {
  monthKey: string;
  geminiConfigured: boolean;
  model: string;
  monthlyBudgetInr: number;
  inputTokens: number;
  outputTokens: number;
  apiCalls: number;
  estimatedCostInr: number;
  remainingBudgetInr: number;
  countsByAction: Record<AiPlannerActionType, number>;
  limitsByAction: Record<AiPlannerActionType, number>;
  records?: AiUsageRecordRow[];
}

export interface SmartReplanProposal {
  summary: string;
  reason: string;
  source: 'gemini' | 'local';
  movedTasksCount: number;
  preservedPriorityCount: number;
  updatedTasks: PlannerTask[];
  weeklyHoursAfter: number;
}

export interface PlannerCacheEntry {
  fingerprint: string;
  monthKey: string;
  createdAt: number;
  source: 'gemini' | 'local';
}

export interface StudyPlannerState {
  studentId: string;
  setup: PlannerSetupProfile;
  tasks: PlannerTask[];
  monthlyPlan: MonthlyTargetPlan;
  goals: StudyGoalItem[];
  backlog: BacklogItem[];
  revisions: RevisionEntry[];
  recommendations: AiRecommendationCard[];
  weeklyTargets: {
    hours: number;
    mcqs: number;
    chapters: number;
    revisions: number;
  };
  aiPlanMeta: {
    weeklyGeneratedMonthKey: string;
    weeklyGeneratedCountThisMonth: number;
    monthlyGeneratedMonthKey: string;
    lastWeeklyFingerprint?: string;
    lastMonthlyFingerprint?: string;
  };
}
