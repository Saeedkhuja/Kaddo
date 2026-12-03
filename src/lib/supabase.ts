import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { Card, UserSettings } from '../types';
import { encodeExamplesToStorage, getCardExamples, normalizeCard } from './storage';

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
    // ignore storage errors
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

// ---------- Cloud DB Mapping ----------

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
  gemini_api_key: string;
  gemini_model: string;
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
  const examples = getCardExamples(card);
  const serializedExamples = encodeExamplesToStorage(examples);
  return {
    id: card.id,
    user_id: userId,
    kanji: card.kanji,
    reading: card.reading,
    meaning: card.meaning,
    mnemonic: card.mnemonic,
    note: card.note,
    compounds: serializedExamples.length > 0 ? serializedExamples : card.compounds || [],
    deck: card.deck || 'Umumiy',
    status: card.status,
    interval: card.interval,
    ease_factor: card.easeFactor,
    repetitions: card.repetitions,
    lapses: card.lapses,
    next_review: card.nextReview,
    last_reviewed: card.lastReviewed,
    created_at: card.createdAt,
    updated_at: card.updatedAt,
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

  const { data, error } = await client
    .from('cards')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as DbCardRow[]).map(fromDbCard);
}

export async function upsertCloudCards(user: User, cards: Card[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || cards.length === 0) return;

  const rows = cards.map((c) => toDbCard(c, user.id));
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { error } = await client.from('cards').upsert(chunk, { onConflict: 'id' });
    if (error) throw error;
  }
}

export async function deleteCloudCard(user: User, cardId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client
    .from('cards')
    .delete()
    .eq('user_id', user.id)
    .eq('id', cardId);
  if (error) throw error;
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
    geminiApiKey: row.gemini_api_key || '',
    geminiModel: (row.gemini_model as UserSettings['geminiModel']) || 'gemini-3.8-flash',
    ttsMode: (row.tts_mode as UserSettings['ttsMode']) || 'auto',
    ttsVoice: (row.tts_voice as UserSettings['ttsVoice']) || 'Charon',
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
    gemini_api_key: settings.geminiApiKey,
    gemini_model: settings.geminiModel,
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
