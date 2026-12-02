import { Card, MiniStory, UserSettings } from '../types';

const CARDS_STORAGE_KEY = 'yapon_anki_cards_v1';
const SETTINGS_STORAGE_KEY = 'yapon_anki_settings_v1';
const STORIES_STORAGE_KEY = 'batkanji_stories_v1';
const IDB_NAME = 'yapon_anki_db';
const IDB_STORE = 'kv';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

const RETIRED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
]);

export function normalizeGeminiModel(model?: string): string {
  const clean = (model || '').trim().replace(/^models\//, '');
  if (!clean || RETIRED_MODELS.has(clean)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return clean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  geminiApiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  ttsMode: 'auto',
  ttsVoice: 'Charon',
  ttsDeviceVoice: '',
  ttsSpeed: 1,
  autoPlay: false,
  showReading: true,
  theme: 'dark',
  humorEnabled: true,
  dailyGoal: 20,
  streakCount: 0,
  lastStudyDate: '',
  dailyReviews: 0,
  updatedAt: new Date(0).toISOString(),
};

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function requestPersistentStorage(): void {
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    navigator.storage.persist().catch(() => {
      // ignore if unsupported
    });
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function writeIdb<T>(key: string, value: T): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function readIdb<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => resolve(null);
  });
}

export function loadCardsSync(): Card[] {
  try {
    const raw = localStorage.getItem(CARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadCardsFallbackIdb(): Promise<Card[]> {
  const lsCards = loadCardsSync();
  if (lsCards.length > 0) return lsCards;
  const idbCards = await readIdb<Card[]>(CARDS_STORAGE_KEY);
  if (Array.isArray(idbCards) && idbCards.length > 0) {
    try {
      localStorage.setItem(CARDS_STORAGE_KEY, JSON.stringify(idbCards));
    } catch {
      // ignore quota errors
    }
    return idbCards;
  }
  return [];
}

export function saveCardsLocal(cards: Card[]): void {
  try {
    localStorage.setItem(CARDS_STORAGE_KEY, JSON.stringify(cards));
  } catch {
    // ignore quota errors
  }
  void writeIdb(CARDS_STORAGE_KEY, cards);
}

export function loadSettingsSync(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      geminiModel: normalizeGeminiModel(parsed.geminiModel),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettingsLocal(settings: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
  void writeIdb(SETTINGS_STORAGE_KEY, settings);
}

export function loadStoriesSync(): MiniStory[] {
  try {
    const raw = localStorage.getItem(STORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoriesLocal(stories: MiniStory[]): void {
  try {
    localStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(stories.slice(0, 12)));
  } catch {
    // ignore quota errors
  }
}

/**
 * Merges local and cloud cards by `id`, keeping whichever copy was updated most recently.
 */
export function mergeCards(localCards: Card[], cloudCards: Card[]): Card[] {
  const map = new Map<string, Card>();
  for (const c of cloudCards) {
    map.set(c.id, c);
  }
  for (const local of localCards) {
    const existing = map.get(local.id);
    if (!existing) {
      map.set(local.id, local);
    } else {
      const localTime = new Date(local.updatedAt).getTime() || 0;
      const cloudTime = new Date(existing.updatedAt).getTime() || 0;
      if (localTime > cloudTime) {
        map.set(local.id, local);
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function updateStreakOnReview(settings: UserSettings): UserSettings {
  const today = getTodayDateString();
  if (settings.lastStudyDate === today) {
    return {
      ...settings,
      dailyReviews: settings.dailyReviews + 1,
      updatedAt: new Date().toISOString(),
    };
  }

  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const y = yesterdayDate.getFullYear();
  const m = String(yesterdayDate.getMonth() + 1).padStart(2, '0');
  const d = String(yesterdayDate.getDate()).padStart(2, '0');
  const yesterday = `${y}-${m}-${d}`;

  const nextStreak =
    settings.lastStudyDate === yesterday ? settings.streakCount + 1 : 1;

  return {
    ...settings,
    streakCount: nextStreak,
    lastStudyDate: today,
    dailyReviews: 1,
    updatedAt: new Date().toISOString(),
  };
}
