export type CardStatus = 'new' | 'learning' | 'mastered';

export type ReviewRating = 1 | 2 | 3 | 4;

export interface Card {
  id: string;
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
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

export type GeminiModel = 'gemini-2.5-flash' | 'gemini-3-flash-preview';
export type TtsMode = 'auto' | 'gemini' | 'webspeech';
export type GeminiMaleVoice = 'Charon' | 'Orus' | 'Fenrir';

export interface UserSettings {
  geminiApiKey: string;
  geminiModel: GeminiModel;
  ttsMode: TtsMode;
  ttsVoice: GeminiMaleVoice;
  ttsDeviceVoice: string;
  ttsSpeed: 0.85 | 1;
  autoPlay: boolean;
  showReading: boolean;
  theme: 'dark' | 'light';
  humorEnabled: boolean;
  dailyGoal: number;
  streakCount: number;
  lastStudyDate: string; // YYYY-MM-DD
  dailyReviews: number;
  updatedAt: string;
}

export type ActiveTab = 'study' | 'dictionary' | 'add';

export type SyncState = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'humor';
  message: string;
}
