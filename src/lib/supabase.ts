import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import {
  Card,
  ImportBatchRecord,
  ImportRecord,
  KanjiPart,
  StudyCardRecord,
  UserSettings,
  VocabularyItem,
} from '../types';
import { GeminiClassifiedError } from './geminiErrors';
import {
  encodeExamplesToStorage,
  ensureUuid,
  getCardExamples,
  isValidUuid,
  normalizeCard,
  normalizeVoice,
} from './storage';

const SUPABASE_CONFIG_KEY = 'yapon_anki_supabase_override';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(): SupabaseRuntimeConfig | null {
  const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey };
  }

  try {
    const raw = localStorage.getItem(SUPABASE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SupabaseRuntimeConfig>;
      if (parsed.url?.trim() && parsed.anonKey?.trim()) {
        return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export function saveSupabaseOverride(url: string, anonKey: string): void {
  if (!url.trim() || !anonKey.trim()) {
    localStorage.removeItem(SUPABASE_CONFIG_KEY);
  } else {
    localStorage.setItem(
      SUPABASE_CONFIG_KEY,
      JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() })
    );
  }
  cachedClient = null;
  cachedSig = '';
}

let cachedClient: SupabaseClient | null = null;
let cachedSig = '';

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (!cachedClient || cachedSig !== sig) {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    cachedSig = sig;
  }
  return cachedClient;
}

export async function signInWithGoogle(): Promise<{ error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      error:
        'Supabase sozlanmagan. Sozlamalarda yoki Vercel Environment Variables da VITE_SUPABASE_URL va VITE_SUPABASE_ANON_KEY ni kiriting.',
    };
  }

  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    return { error: error.message };
  }
  return {};
}

export async function signOutGoogle(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

// ---------- Cloud DB Mapping (Cards & Settings — ZERO API keys stored!) ----------

interface DbCardRow {
  id: string;
  user_id: string;
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
  compounds: string[];
  deck: string;
  status: 'new' | 'learning' | 'mastered';
  interval: number;
  ease_factor: number;
  repetitions: number;
  lapses: number;
  next_review: string;
  last_reviewed: string | null;
  created_at: string;
  updated_at: string;
}

interface DbSettingsRow {
  user_id: string;
  tts_mode: string;
  tts_voice: string;
  tts_device_voice: string;
  auto_play: boolean;
  show_reading: boolean;
  theme: 'dark' | 'light';
  humor_enabled: boolean;
  streak_count: number;
  last_study_date: string;
  daily_reviews: number;
  updated_at: string;
}

function toDbCard(card: Card, userId: string): DbCardRow {
  const normalized = normalizeCard(card);
  const examples = getCardExamples(normalized);
  const serializedExamples = encodeExamplesToStorage(examples);
  return {
    id: ensureUuid(normalized.id),
    user_id: userId,
    kanji: normalized.kanji,
    reading: normalized.reading,
    meaning: normalized.meaning,
    mnemonic: normalized.mnemonic,
    note: normalized.note,
    compounds: serializedExamples.length > 0 ? serializedExamples : normalized.compounds || [],
    deck: normalized.deck || 'Umumiy',
    status: normalized.status,
    interval: normalized.interval,
    ease_factor: normalized.easeFactor,
    repetitions: normalized.repetitions,
    lapses: normalized.lapses,
    next_review: normalized.nextReview,
    last_reviewed: normalized.lastReviewed,
    created_at: normalized.createdAt,
    updated_at: normalized.updatedAt,
  };
}

function fromDbCard(row: DbCardRow): Card {
  return normalizeCard({
    id: row.id,
    kanji: row.kanji,
    reading: row.reading || '',
    meaning: row.meaning || '',
    mnemonic: row.mnemonic || '',
    note: row.note || '',
    compounds: Array.isArray(row.compounds) ? row.compounds : [],
    deck: row.deck || 'Umumiy',
    status: row.status || 'new',
    interval: Number(row.interval) || 0,
    easeFactor: Number(row.ease_factor) || 2.5,
    repetitions: Number(row.repetitions) || 0,
    lapses: Number(row.lapses) || 0,
    nextReview: row.next_review || new Date().toISOString(),
    lastReviewed: row.last_reviewed || null,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  });
}

export async function fetchCloudCards(user: User): Promise<Card[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const pageSize = 1000;
  const allRows: DbCardRow[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await client
      .from('cards')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const rows = (data as DbCardRow[]) || [];
    allRows.push(...rows);
    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return allRows.map(fromDbCard);
}

export async function upsertCloudCards(user: User, cards: Card[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || cards.length === 0) return;

  const deduped = new Map<string, DbCardRow>();
  for (const card of cards) {
    const row = toDbCard(card, user.id);
    if (isValidUuid(row.id)) {
      deduped.set(row.id, row);
    }
  }
  const rows = Array.from(deduped.values());
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { error } = await client.from('cards').upsert(chunk, { onConflict: 'id' });
    if (error) throw error;
  }
}

export async function deleteCloudCards(user: User, cardIds: string[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || cardIds.length === 0) return;

  const validIds = Array.from(
    new Set(cardIds.map((id) => ensureUuid(id)).filter((id) => isValidUuid(id)))
  );
  for (let i = 0; i < validIds.length; i += 100) {
    const chunk = validIds.slice(i, i + 100);
    const { error } = await client
      .from('cards')
      .delete()
      .eq('user_id', user.id)
      .in('id', chunk);
    if (error) throw error;
  }
}

export async function fetchCloudSettings(user: User): Promise<Partial<UserSettings> | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('user_settings')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const row = data as DbSettingsRow;
  return {
    ttsMode: (row.tts_mode as UserSettings['ttsMode']) || 'auto',
    ttsVoice: normalizeVoice(row.tts_voice),
    ttsDeviceVoice: row.tts_device_voice || '',
    autoPlay: Boolean(row.auto_play),
    showReading: row.show_reading !== false,
    theme: row.theme === 'light' ? 'light' : 'dark',
    humorEnabled: Boolean(row.humor_enabled),
    streakCount: Number(row.streak_count) || 0,
    lastStudyDate: row.last_study_date || '',
    dailyReviews: Number(row.daily_reviews) || 0,
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export async function upsertCloudSettings(user: User, settings: UserSettings): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const row: DbSettingsRow = {
    user_id: user.id,
    tts_mode: settings.ttsMode,
    tts_voice: settings.ttsVoice,
    tts_device_voice: settings.ttsDeviceVoice,
    auto_play: settings.autoPlay,
    show_reading: settings.showReading,
    theme: settings.theme,
    humor_enabled: settings.humorEnabled,
    streak_count: settings.streakCount,
    last_study_date: settings.lastStudyDate,
    daily_reviews: settings.dailyReviews,
    updated_at: settings.updatedAt,
  };

  const { error } = await client.from('user_settings').upsert(row, { onConflict: 'user_id' });
  if (error) throw error;
}

// ---------- Batch Vocabulary Import Tables (imports, import_batches, vocabulary, study_cards) ----------

function wrapSupabaseSaveError(err: unknown): never {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : 'Supabase saqlash xatosi';
  throw new GeminiClassifiedError({
    code: 'supabase_save_error',
    message: `Supabase saqlash xatosi: ${msg}`,
    retryable: false,
    isRateLimit: false,
    status: null,
  });
}

export async function upsertCloudImport(user: User, rec: ImportRecord): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('imports').upsert(
    {
      id: ensureUuid(rec.id),
      user_id: user.id,
      lesson: rec.lesson,
      raw_text: rec.rawText,
      total_words: rec.totalWords,
      completed_words: rec.completedWords,
      status: rec.status,
      created_at: rec.createdAt,
      updated_at: rec.updatedAt,
    },
    { onConflict: 'id' }
  );
  if (error) wrapSupabaseSaveError(error);
}

export async function upsertCloudImportBatches(
  user: User,
  batches: ImportBatchRecord[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || batches.length === 0) return;
  const rows = batches.map((b) => ({
    id: ensureUuid(b.id),
    import_id: ensureUuid(b.importId),
    user_id: user.id,
    batch_index: b.batchIndex,
    words_json: b.words,
    status: b.status,
    attempts: b.attempts,
    last_error: b.lastError || '',
    next_retry_at: b.nextRetryAt,
    created_at: b.createdAt,
    updated_at: b.updatedAt,
  }));
  const { error } = await client
    .from('import_batches')
    .upsert(rows, { onConflict: 'import_id,batch_index' });
  if (error) wrapSupabaseSaveError(error);
}

export async function upsertCloudVocabulary(
  user: User,
  items: VocabularyItem[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || items.length === 0) return;

  const rows = items.map((v) => ({
    id: ensureUuid(v.id),
    user_id: user.id,
    import_id: ensureUuid(v.importId),
    lesson: v.lesson,
    word: v.word,
    kana: v.kana,
    romaji: v.romaji,
    meaning_uz: v.meaningUz,
    kanji_parts_json: v.kanjiParts,
    association_uz: v.associationUz,
    example_japanese: v.exampleJapanese,
    example_kana: v.exampleKana,
    example_uz: v.exampleUz,
    note: v.note || '',
    confidence: v.confidence,
    status: v.status,
    created_at: v.createdAt,
    updated_at: v.updatedAt,
  }));

  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { error } = await client
      .from('vocabulary')
      .upsert(chunk, { onConflict: 'import_id,lesson,word' });
    if (error) wrapSupabaseSaveError(error);
  }
}

export async function upsertCloudStudyCards(
  user: User,
  studyCards: StudyCardRecord[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || studyCards.length === 0) return;

  const rows = studyCards.map((sc) => ({
    id: ensureUuid(sc.id),
    user_id: user.id,
    vocabulary_id: ensureUuid(sc.vocabularyId),
    card_type: sc.cardType,
    front_json: sc.frontJson,
    back_json: sc.backJson,
    attempts: sc.attempts,
    correct_count: sc.correctCount,
    wrong_count: sc.wrongCount,
    next_review_at: sc.nextReviewAt,
    last_reviewed_at: sc.lastReviewedAt,
    created_at: sc.createdAt,
  }));

  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { error } = await client
      .from('study_cards')
      .upsert(chunk, { onConflict: 'vocabulary_id,card_type' });
    if (error) wrapSupabaseSaveError(error);
  }
}

export async function fetchLatestCloudImportSession(user: User): Promise<{
  importRecord: ImportRecord;
  batches: ImportBatchRecord[];
  vocabulary: VocabularyItem[];
  studyCards: StudyCardRecord[];
} | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data: impRows, error: impErr } = await client
    .from('imports')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1);

  if (impErr || !impRows || impRows.length === 0) return null;
  const imp = impRows[0] as Record<string, unknown>;
  const importId = String(imp.id);

  const [batchRes, vocabRes] = await Promise.all([
    client
      .from('import_batches')
      .select('*')
      .eq('import_id', importId)
      .order('batch_index', { ascending: true }),
    client.from('vocabulary').select('*').eq('import_id', importId),
  ]);

  if (batchRes.error) return null;

  const batches: ImportBatchRecord[] = (batchRes.data || []).map((b: Record<string, unknown>) => ({
    id: String(b.id),
    importId: String(b.import_id),
    batchIndex: Number(b.batch_index) || 0,
    words: Array.isArray(b.words_json) ? (b.words_json as string[]) : [],
    status: (b.status as ImportBatchRecord['status']) || 'pending',
    attempts: Number(b.attempts) || 0,
    lastError: String(b.last_error || ''),
    nextRetryAt: b.next_retry_at ? String(b.next_retry_at) : null,
    createdAt: String(b.created_at || new Date().toISOString()),
    updatedAt: String(b.updated_at || new Date().toISOString()),
  }));

  const vocabulary: VocabularyItem[] = (vocabRes.data || []).map((v: Record<string, unknown>) => ({
    id: String(v.id),
    importId: String(v.import_id),
    lesson: String(v.lesson || 'Umumiy'),
    word: String(v.word || ''),
    kana: String(v.kana || ''),
    romaji: String(v.romaji || ''),
    meaningUz: String(v.meaning_uz || ''),
    kanjiParts: Array.isArray(v.kanji_parts_json) ? (v.kanji_parts_json as KanjiPart[]) : [],
    associationUz: String(v.association_uz || ''),
    exampleJapanese: String(v.example_japanese || ''),
    exampleKana: String(v.example_kana || ''),
    exampleUz: String(v.example_uz || ''),
    note: String(v.note || ''),
    confidence: Number(v.confidence) || 0.8,
    status: (v.status as VocabularyItem['status']) || 'ready',
    createdAt: String(v.created_at || new Date().toISOString()),
    updatedAt: String(v.updated_at || new Date().toISOString()),
  }));

  const vocabIds = vocabulary.map((v) => v.id);
  let studyCards: StudyCardRecord[] = [];
  if (vocabIds.length > 0) {
    const { data: scData } = await client
      .from('study_cards')
      .select('*')
      .in('vocabulary_id', vocabIds);
    studyCards = (scData || []).map((sc: Record<string, unknown>) => ({
      id: String(sc.id),
      vocabularyId: String(sc.vocabulary_id),
      cardType: sc.card_type as StudyCardRecord['cardType'],
      frontJson: (sc.front_json as Record<string, unknown>) || {},
      backJson: (sc.back_json as Record<string, unknown>) || {},
      attempts: Number(sc.attempts) || 0,
      correctCount: Number(sc.correct_count) || 0,
      wrongCount: Number(sc.wrong_count) || 0,
      nextReviewAt: String(sc.next_review_at || new Date().toISOString()),
      lastReviewedAt: sc.last_reviewed_at ? String(sc.last_reviewed_at) : null,
      createdAt: String(sc.created_at || new Date().toISOString()),
    }));
  }

  return {
    importRecord: {
      id: importId,
      lesson: String(imp.lesson || 'Umumiy'),
      rawText: String(imp.raw_text || ''),
      totalWords: Number(imp.total_words) || 0,
      completedWords: Number(imp.completed_words) || 0,
      status: (imp.status as ImportRecord['status']) || 'pending',
      createdAt: String(imp.created_at || new Date().toISOString()),
      updatedAt: String(imp.updated_at || new Date().toISOString()),
    },
    batches,
    vocabulary,
    studyCards,
  };
}
