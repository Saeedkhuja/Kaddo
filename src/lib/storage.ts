import { Card, ExampleSentence, UserSettings } from '../types';

const CARDS_STORAGE_KEY = 'yapon_anki_cards_v1';
const SETTINGS_STORAGE_KEY = 'yapon_anki_settings_v1';
const IDB_NAME = 'yapon_anki_db';
const IDB_STORE = 'kv';
const EXAMPLE_PREFIX = 'EX|';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

const RETIRED_MODELS = new Set([
  'gemini-2.5-flash-lite-preview-06-17',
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

/**
 * Encodes structured natural ExampleSentence entries into string[] so existing
 * Supabase `compounds jsonb` column stores them with zero schema migration.
 */
export function encodeExamplesToStorage(examples: ExampleSentence[]): string[] {
  return examples
    .filter((ex) => ex && ex.ja.trim())
    .map((ex) => `${EXAMPLE_PREFIX}${JSON.stringify({
      ja: ex.ja.trim(),
      reading: (ex.reading || '').trim(),
      uz: (ex.uz || '').trim(),
    })}`);
}

/**
 * Extracts structured natural ExampleSentence entries from a Card's `examples` or `compounds`.
 * Ignores legacy Jukugo strings (without EX| prefix) so Jukugo never clutters the UI.
 */
export function getCardExamples(card: Pick<Card, 'examples' | 'compounds'>): ExampleSentence[] {
  if (Array.isArray(card.examples) && card.examples.length > 0) {
    return card.examples.filter((e) => e && e.ja?.trim());
  }
  const parsed: ExampleSentence[] = [];
  if (Array.isArray(card.compounds)) {
    for (const raw of card.compounds) {
      if (typeof raw === 'string' && raw.startsWith(EXAMPLE_PREFIX)) {
        try {
          const obj = JSON.parse(raw.slice(EXAMPLE_PREFIX.length)) as Partial<ExampleSentence>;
          if (obj.ja?.trim()) {
            parsed.push({
              ja: obj.ja.trim(),
              reading: (obj.reading || '').trim(),
              uz: (obj.uz || '').trim(),
            });
          }
        } catch {
          // ignore malformed entry
        }
      }
    }
  }
  return parsed;
}

export function normalizeCard(raw: Card): Card {
  const examples = getCardExamples(raw);
  const encoded = encodeExamplesToStorage(examples);
  return {
    ...raw,
    kanji: String(raw.kanji || '').trim(),
    reading: String(raw.reading || '').trim(),
    meaning: String(raw.meaning || '').trim(),
    mnemonic: String(raw.mnemonic || '').trim(),
    note: String(raw.note || '').trim(),
    deck: String(raw.deck || 'Umumiy').trim() || 'Umumiy',
    examples,
    compounds: encoded.length > 0 ? encoded : Array.isArray(raw.compounds) ? raw.compounds : [],
  };
}

export const DEFAULT_SETTINGS: UserSettings = {
  geminiApiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  ttsMode: 'auto',
  ttsVoice: 'Charon',
  ttsDeviceVoice: '',
  ttsSpeed: 1,
  autoPlay: true,
  showReading: true,
  theme: 'dark',
  humorEnabled: false,
  dailyGoalEnabled: false,
  dailyGoal: 150,
  testDirection: 'both',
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
    return Array.isArray(parsed) ? parsed.map(normalizeCard) : [];
  } catch {
    return [];
  }
}

export async function loadCardsFallbackIdb(): Promise<Card[]> {
  const lsCards = loadCardsSync();
  if (lsCards.length > 0) return lsCards;
  const idbCards = await readIdb<Card[]>(CARDS_STORAGE_KEY);
  if (Array.isArray(idbCards) && idbCards.length > 0) {
    const normalized = idbCards.map(normalizeCard);
    try {
      localStorage.setItem(CARDS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore quota errors
    }
    return normalized;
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
      dailyGoal: typeof parsed.dailyGoal === 'number' && parsed.dailyGoal > 0 ? parsed.dailyGoal : 150,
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

/**
 * Merges local and cloud cards by `id`, keeping whichever copy was updated most recently.
 */
export function mergeCards(localCards: Card[], cloudCards: Card[]): Card[] {
  const map = new Map<string, Card>();
  for (const c of cloudCards) {
    map.set(c.id, normalizeCard(c));
  }
  for (const local of localCards) {
    const existing = map.get(local.id);
    if (!existing) {
      map.set(local.id, normalizeCard(local));
    } else {
      const localTime = new Date(local.updatedAt).getTime() || 0;
      const cloudTime = new Date(existing.updatedAt).getTime() || 0;
      if (localTime > cloudTime) {
        map.set(local.id, normalizeCard(local));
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
