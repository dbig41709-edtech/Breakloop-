import type { NeetSubject } from './community';

export type QuestionDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface NeetQuestionItem {
  id: string;
  code?: string;
  subject: NeetSubject;
  chapter: string;
  difficulty: QuestionDifficulty;
  questionText: string;
  options: string[]; // Exactly 4 options
  correctOption: number; // 1 to 4
  correctAnswer: string;
  explanation: string;
  imagePath?: string;
  isPublished: boolean;
  createdBy?: string;
  createdAt?: string;
}

export interface QuestionImportRow {
  code?: string;
  questionText: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  correctOption: number | string;
  correctAnswer?: string;
  explanation?: string;
  subject?: NeetSubject;
  chapter?: string;
  difficulty?: QuestionDifficulty;
}

export interface QuestionValidationResult {
  valid: boolean;
  rowNumber: number;
  error?: string;
  question?: NeetQuestionItem;
}

export interface QuizAttemptRecord {
  id: string;
  userId: string;
  sessionId: string;
  subject?: string;
  chapter?: string;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  scorePercentage: number;
  answersSnapshot: Array<{
    questionId: string;
    selectedOption: number;
    correct: boolean;
  }>;
  createdAt: string;
}
