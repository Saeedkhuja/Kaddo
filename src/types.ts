export type CardStatus = 'new' | 'learning' | 'mastered';

export type ReviewRating = 1 | 2 | 3 | 4;

export interface ExampleSentence {
  ja: string;
  reading: string;
  uz: string;
}

export interface Card {
  id: string;
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
  /** Structured natural example sentences in Japanese + Kana + Uzbek */
  examples?: ExampleSentence[];
  /** Storage/cloud compatibility column (stores serialized EX| examples cleanly) */
  compounds: string[];
  deck: string;
  status: CardStatus;
  /** Interval in days (0.5 = 12 hours, 0 = <1 min) */
  interval: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  nextReview: string; // ISO string
  lastReviewed: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TtsMode = 'auto' | 'gemini' | 'webspeech';
export type GeminiMaleVoice = 'Charon' | 'Orus' | 'Fenrir' | 'Iapetus' | 'Kore' | 'Sulafat';

export type StudyPhase = 'learn' | 'test';
export type TestDirection = 'kanji_to_meaning' | 'meaning_to_kanji' | 'both';

export interface UserSettings {
  ttsMode: TtsMode;
  ttsVoice: GeminiMaleVoice;
  ttsDeviceVoice: string;
  ttsSpeed: 0.85 | 1;
  autoPlay: boolean;
  showReading: boolean;
  theme: 'dark' | 'light';
  humorEnabled: boolean;
  dailyGoalEnabled: boolean;
  dailyGoal: number;
  testDirection: TestDirection;
  streakCount: number;
  lastStudyDate: string; // YYYY-MM-DD
  dailyReviews: number;
  updatedAt: string;
}

export type ActiveTab = 'path' | 'dictionary' | 'add' | 'achievements';

export type SyncState = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'humor';
  message: string;
}

export interface XpProgressState {
  totalXp: number;
  dailyXp: number;
  lastActivityDate: string; // YYYY-MM-DD
  learnedToday: number;
  bestComboToday: number;
  bestComboAllTime: number;
  lessonsCompleted: number;
  sketchPractices: number;
  completedStageKeys: string[];
  claimedQuestKeys: string[];
  unlockedBadges: string[];
  freePathMode: boolean;
}

export interface SkillStage {
  key: string;
  deck: string;
  order: number;
  title: string;
  kind: 'lesson' | 'checkpoint';
  cardIds: string[];
  newCount: number;
  dueCount: number;
  masteredCount: number;
  isUnlocked: boolean;
  isCompleted: boolean;
  stars: 0 | 1 | 2 | 3;
}

// ---------- Batch Vocabulary Import & 6-Type Study Cards ----------

export type BatchStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'rate_limited'
  | 'needs_review';

export type VocabularyStatus = 'ready' | 'needs_review' | 'failed';

export type StudyCardType =
  | 'kanji_to_kana_meaning'
  | 'kanji_to_parts_assoc'
  | 'kana_to_kanji_meaning'
  | 'kana_meaning_to_kanji'
  | 'kana_meaning_to_writing'
  | 'example_cloze';

export interface KanjiPart {
  kanji: string;
  meaningUz: string;
}

export interface VocabularyItem {
  id: string;
  importId: string;
  lesson: string;
  word: string;
  kana: string;
  romaji: string;
  meaningUz: string;
  kanjiParts: KanjiPart[];
  associationUz: string;
  exampleJapanese: string;
  exampleKana: string;
  exampleUz: string;
  note?: string;
  confidence: number;
  status: VocabularyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface StudyCardRecord {
  id: string;
  vocabularyId: string;
  cardType: StudyCardType;
  frontJson: Record<string, unknown>;
  backJson: Record<string, unknown>;
  attempts: number;
  correctCount: number;
  wrongCount: number;
  nextReviewAt: string;
  lastReviewedAt: string | null;
  createdAt: string;
}

export interface ImportBatchRecord {
  id: string;
  importId: string;
  batchIndex: number;
  words: string[];
  status: BatchStatus;
  attempts: number;
  lastError: string;
  nextRetryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ImportRecord {
  id: string;
  lesson: string;
  rawText: string;
  totalWords: number;
  completedWords: number;
  status: BatchStatus;
  createdAt: string;
  updatedAt: string;
}
