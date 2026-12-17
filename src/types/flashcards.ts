export type FlashcardSubject = 'Physics' | 'Chemistry' | 'Biology';

export type CardStatus = 'unseen' | 'known' | 'revision';

export interface NeetFlashcard {
  id: string;
  deckId: string;
  subject: FlashcardSubject;
  chapter: string;
  topic: string;
  question: string;
  answer: string;
  tip?: string;
}

export interface FlashcardDeck {
  id: string;
  subject: FlashcardSubject;
  chapter: string;
  topic: string;
  ncertUnit: string;
  cards: NeetFlashcard[];
}

export type FlashcardProgressMap = Record<string, CardStatus>;
