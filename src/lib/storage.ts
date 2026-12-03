import { Card, ExampleSentence, GeminiMaleVoice, UserSettings, XpProgressState } from '../types';

const CARDS_STORAGE_KEY = 'yapon_anki_cards_v1';
const SETTINGS_STORAGE_KEY = 'yapon_anki_settings_v1';
const DELETED_TOMBSTONES_KEY = 'yapon_anki_deleted_cards_v1';
const XP_PROGRESS_KEY = 'kotozen_progress_v1';
const IDB_NAME = 'yapon_anki_db';
const IDB_STORE = 'kv';
const EXAMPLE_PREFIX = 'EX|';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOMBSTONE_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

export interface DeletionTombstone {
  deletedAt: string;
  cloudDeleted?: boolean;
}

export type DeletionTombstoneMap = Record<string, DeletionTombstone>;

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

const VALID_VOICES = new Set<GeminiMaleVoice>([
  'Charon',
  'Orus',
  'Fenrir',
  'Iapetus',
  'Kore',
  'Sulafat',
]);

export function normalizeVoice(voice?: string): GeminiMaleVoice {
  if (voice && VALID_VOICES.has(voice as GeminiMaleVoice)) {
    return voice as GeminiMaleVoice;
  }
  return 'Charon';
}

export function isDeprecatedGeminiModel(model?: string): boolean {
  const clean = (model || '').trim().replace(/^models\//, '').toLowerCase();
  if (!clean) return true;
  return (
    clean.startsWith('gemini-2.5-') ||
    clean.startsWith('gemini-2.0-') ||
    clean.startsWith('gemini-1.5-') ||
    clean.startsWith('gemini-1.0-') ||
    clean === 'gemini-3-flash-preview'
  );
}

export function normalizeGeminiModel(model?: string): string {
  const clean = (model || '').trim().replace(/^models\//, '');
  if (!clean || isDeprecatedGeminiModel(clean)) {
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
    .map(
      (ex) =>
        `${EXAMPLE_PREFIX}${JSON.stringify({
          ja: ex.ja.trim(),
          reading: (ex.reading || '').trim(),
          uz: (ex.uz || '').trim(),
        })}`
    );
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

export function isValidUuid(id: unknown): id is string {
  return typeof id === 'string' && UUID_REGEX.test(id.trim());
}

/**
 * Guarantees a valid Postgres UUID string. Preserves existing UUIDs (lowercased)
 * and deterministically hashes legacy non-UUID strings so merges stay stable.
 */
export function ensureUuid(id?: unknown): string {
  if (isValidUuid(id)) return id.trim().toLowerCase();
  const raw = typeof id === 'string' ? id.trim() : '';
  if (!raw) return createUuid();

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (ch + (i << 3)), 0x27d4eb2f) >>> 0;
  }
  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');
  const p3 = '4' + hex.slice(13, 16);
  const v4 = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  const p4 = v4 + hex.slice(17, 20);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${p3}-${p4}-${hex.slice(20, 32)}`;
}

export function normalizeCard(raw: Card): Card {
  const examples = getCardExamples(raw);
  const encoded = encodeExamplesToStorage(examples);
  const nowIso = new Date().toISOString();
  return {
    ...raw,
    id: ensureUuid(raw.id),
    kanji: String(raw.kanji || '').trim(),
    reading: String(raw.reading || '').trim(),
    meaning: String(raw.meaning || '').trim(),
    mnemonic: String(raw.mnemonic || '').trim(),
    note: String(raw.note || '').trim(),
    deck: String(raw.deck || 'Umumiy').trim() || 'Umumiy',
    status: raw.status === 'learning' || raw.status === 'mastered' ? raw.status : 'new',
    interval: Number.isFinite(Number(raw.interval)) ? Number(raw.interval) : 0,
    easeFactor:
      Number.isFinite(Number(raw.easeFactor)) && Number(raw.easeFactor) >= 1.3
        ? Number(raw.easeFactor)
        : 2.5,
    repetitions: Number.isFinite(Number(raw.repetitions)) ? Number(raw.repetitions) : 0,
    lapses: Number.isFinite(Number(raw.lapses)) ? Number(raw.lapses) : 0,
    nextReview: raw.nextReview || nowIso,
    lastReviewed: raw.lastReviewed ?? null,
    createdAt: raw.createdAt || nowIso,
    updatedAt: raw.updatedAt || nowIso,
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
  humorEnabled: true,
  dailyGoalEnabled: true,
  dailyGoal: 20,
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

let idbWriteChain: Promise<void> = Promise.resolve();

function writeIdb<T>(key: string, value: T): Promise<void> {
  idbWriteChain = idbWriteChain
    .catch(() => undefined)
    .then(async () => {
      const db = await openIdb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    });
  return idbWriteChain;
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

function normalizeTombstones(raw: unknown): DeletionTombstoneMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: DeletionTombstoneMap = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const id = ensureUuid(key);
    if (typeof val === 'string') {
      result[id] = { deletedAt: val, cloudDeleted: false };
    } else if (val && typeof val === 'object') {
      const obj = val as Partial<DeletionTombstone>;
      if (typeof obj.deletedAt === 'string' && obj.deletedAt) {
        result[id] = { deletedAt: obj.deletedAt, cloudDeleted: Boolean(obj.cloudDeleted) };
      }
    }
  }
  return result;
}

export function loadDeletedTombstonesSync(): DeletionTombstoneMap {
  try {
    const raw = localStorage.getItem(DELETED_TOMBSTONES_KEY);
    if (!raw) return {};
    return normalizeTombstones(JSON.parse(raw));
  } catch {
    return {};
  }
}

export async function loadDeletedTombstonesFallbackIdb(): Promise<DeletionTombstoneMap> {
  const ls = loadDeletedTombstonesSync();
  const idb = normalizeTombstones(await readIdb<unknown>(DELETED_TOMBSTONES_KEY));
  const merged: DeletionTombstoneMap = { ...idb };
  for (const [id, entry] of Object.entries(ls)) {
    const prev = merged[id];
    const prevTime = prev ? new Date(prev.deletedAt).getTime() || 0 : 0;
    const nextTime = new Date(entry.deletedAt).getTime() || 0;
    if (!prev || nextTime >= prevTime) {
      merged[id] = {
        deletedAt: entry.deletedAt,
        cloudDeleted: Boolean(entry.cloudDeleted || prev?.cloudDeleted),
      };
    }
  }
  if (Object.keys(merged).length > 0) {
    saveDeletedTombstones(merged);
  }
  return merged;
}

export function saveDeletedTombstones(tombstones: DeletionTombstoneMap): void {
  try {
    localStorage.setItem(DELETED_TOMBSTONES_KEY, JSON.stringify(tombstones));
  } catch {
    // ignore quota errors
  }
  void writeIdb(DELETED_TOMBSTONES_KEY, tombstones);
}

export function pruneConfirmedTombstones(
  tombstones: DeletionTombstoneMap,
  cloudCardIds: Set<string>
): DeletionTombstoneMap {
  const now = Date.now();
  const next: DeletionTombstoneMap = {};
  for (const [id, entry] of Object.entries(tombstones)) {
    const ts = new Date(entry.deletedAt).getTime() || 0;
    const expired = now - ts > TOMBSTONE_RETENTION_MS;
    if (entry.cloudDeleted && !cloudCardIds.has(id) && expired) {
      continue;
    }
    next[id] = entry;
  }
  return next;
}

export function loadCardsSync(): Card[] {
  try {
    const raw = localStorage.getItem(CARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const tombstones = loadDeletedTombstonesSync();
    return parsed
      .map(normalizeCard)
      .filter((card) => {
        const tomb = tombstones[card.id];
        if (!tomb) return true;
        const deletedTime = new Date(tomb.deletedAt).getTime() || 0;
        const cardTime = new Date(card.updatedAt).getTime() || 0;
        return cardTime > deletedTime;
      });
  } catch {
    return [];
  }
}

export async function loadCardsFallbackIdb(): Promise<Card[]> {
  const hasLsKey = (() => {
    try {
      return localStorage.getItem(CARDS_STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  })();
  const lsCards = loadCardsSync();
  if (hasLsKey) return lsCards;

  const [idbCards, tombstones] = await Promise.all([
    readIdb<Card[]>(CARDS_STORAGE_KEY),
    loadDeletedTombstonesFallbackIdb(),
  ]);
  if (Array.isArray(idbCards) && idbCards.length > 0) {
    const normalized = idbCards
      .map(normalizeCard)
      .filter((card) => {
        const tomb = tombstones[card.id];
        if (!tomb) return true;
        const deletedTime = new Date(tomb.deletedAt).getTime() || 0;
        const cardTime = new Date(card.updatedAt).getTime() || 0;
        return cardTime > deletedTime;
      });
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
      ttsVoice: normalizeVoice(parsed.ttsVoice),
      dailyGoal: typeof parsed.dailyGoal === 'number' && parsed.dailyGoal > 0 ? parsed.dailyGoal : 20,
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

export function createDefaultProgress(seedCards: Card[] = [], seedStreak = 0): XpProgressState {
  const learnedOrMore = seedCards.filter((c) => c.status !== 'new').length;
  const mastered = seedCards.filter((c) => c.status === 'mastered' || c.interval >= 14).length;
  const baselineXp = learnedOrMore * 10 + mastered * 25 + seedStreak * 20;
  return {
    totalXp: baselineXp,
    dailyXp: 0,
    lastActivityDate: '',
    learnedToday: 0,
    bestComboToday: 0,
    bestComboAllTime: 0,
    lessonsCompleted: Math.floor(learnedOrMore / 6),
    sketchPractices: 0,
    completedStageKeys: [],
    claimedQuestKeys: [],
    unlockedBadges: [],
    freePathMode: false,
  };
}

function normalizeProgress(raw: Partial<XpProgressState> | null): XpProgressState {
  const base = createDefaultProgress();
  if (!raw) return base;
  const today = getTodayDateString();
  const isToday = raw.lastActivityDate === today;
  return {
    totalXp: Math.max(0, Number(raw.totalXp) || 0),
    dailyXp: isToday ? Math.max(0, Number(raw.dailyXp) || 0) : 0,
    lastActivityDate: typeof raw.lastActivityDate === 'string' ? raw.lastActivityDate : '',
    learnedToday: isToday ? Math.max(0, Number(raw.learnedToday) || 0) : 0,
    bestComboToday: isToday ? Math.max(0, Number(raw.bestComboToday) || 0) : 0,
    bestComboAllTime: Math.max(0, Number(raw.bestComboAllTime) || 0),
    lessonsCompleted: Math.max(0, Number(raw.lessonsCompleted) || 0),
    sketchPractices: Math.max(0, Number(raw.sketchPractices) || 0),
    completedStageKeys: Array.isArray(raw.completedStageKeys) ? raw.completedStageKeys : [],
    claimedQuestKeys: Array.isArray(raw.claimedQuestKeys) ? raw.claimedQuestKeys : [],
    unlockedBadges: Array.isArray(raw.unlockedBadges) ? raw.unlockedBadges : [],
    freePathMode: Boolean(raw.freePathMode),
  };
}

export function loadProgressSync(seedCards: Card[] = [], seedStreak = 0): XpProgressState {
  try {
    const raw = localStorage.getItem(XP_PROGRESS_KEY);
    if (!raw) return createDefaultProgress(seedCards, seedStreak);
    return normalizeProgress(JSON.parse(raw) as Partial<XpProgressState>);
  } catch {
    return createDefaultProgress(seedCards, seedStreak);
  }
}

export async function loadProgressFallbackIdb(): Promise<XpProgressState | null> {
  const idb = await readIdb<Partial<XpProgressState>>(XP_PROGRESS_KEY);
  if (!idb) return null;
  const norm = normalizeProgress(idb);
  try {
    if (!localStorage.getItem(XP_PROGRESS_KEY)) {
      localStorage.setItem(XP_PROGRESS_KEY, JSON.stringify(norm));
    }
  } catch {
    // ignore
  }
  return norm;
}

export function saveProgressLocal(progress: XpProgressState): void {
  try {
    localStorage.setItem(XP_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore
  }
  void writeIdb(XP_PROGRESS_KEY, progress);
}

/**
 * Merges local and cloud cards by `id`, keeping whichever copy was updated most recently,
 * while strictly respecting local deletion tombstones so deleted cards never resurrect.
 */
export function mergeCards(
  localCards: Card[],
  cloudCards: Card[],
  tombstones: DeletionTombstoneMap = {}
): Card[] {
  const map = new Map<string, Card>();
  for (const c of cloudCards) {
    const normalized = normalizeCard(c);
    const tomb = tombstones[normalized.id];
    if (tomb) {
      const deletedTime = new Date(tomb.deletedAt).getTime() || 0;
      const cloudTime = new Date(normalized.updatedAt).getTime() || 0;
      if (deletedTime >= cloudTime) {
        continue;
      }
    }
    map.set(normalized.id, normalized);
  }
  for (const local of localCards) {
    const normalizedLocal = normalizeCard(local);
    const tomb = tombstones[normalizedLocal.id];
    if (tomb) {
      const deletedTime = new Date(tomb.deletedAt).getTime() || 0;
      const localTime = new Date(normalizedLocal.updatedAt).getTime() || 0;
      if (deletedTime >= localTime) {
        continue;
      }
    }
    const existing = map.get(normalizedLocal.id);
    if (!existing) {
      map.set(normalizedLocal.id, normalizedLocal);
    } else {
      const localTime = new Date(normalizedLocal.updatedAt).getTime() || 0;
      const cloudTime = new Date(existing.updatedAt).getTime() || 0;
      if (localTime > cloudTime) {
        map.set(normalizedLocal.id, normalizedLocal);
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

  const nextStreak = settings.lastStudyDate === yesterday ? settings.streakCount + 1 : 1;

  return {
    ...settings,
    streakCount: nextStreak,
    lastStudyDate: today,
    dailyReviews: 1,
    updatedAt: new Date().toISOString(),
  };
}
