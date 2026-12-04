// Hybrid TTS Engine:
// Plays cached Gemini audio (<15ms) or immediate Web Speech (0ms),
// and fetches new Gemini 3.8 TTS audio ONLY via server Edge Function /api/tts (never with browser API key).

import { GeminiMaleVoice, TtsMode } from '../types';
import { getSupabaseClient } from './supabase';

const AUDIO_DB_NAME = 'yapon_anki_audio_db';
const AUDIO_STORE = 'clips';

export const GEMINI_STUDIO_VOICES: { id: GeminiMaleVoice; label: string; desc: string }[] = [
  { id: 'Charon', label: 'Charon — Vazmin erkak', desc: 'Past, jiddiy va tabiiy diktor ovozi' },
  { id: 'Orus', label: 'Orus — Aniq erkak', desc: 'Tiniq, qat’iy va ravon talaffuz' },
  { id: 'Fenrir', label: 'Fenrir — Jonli erkak', desc: 'Energiyali va tabiiy suhbat ohangi' },
  { id: 'Iapetus', label: 'Iapetus — Tiniq diktor', desc: 'O‘quv darslari uchun sof talaffuz' },
  { id: 'Kore', label: 'Kore — Qat’iy ayol', desc: 'Ravshan va mayin studiya ovozi' },
  { id: 'Sulafat', label: 'Sulafat — Iliq ohang', desc: 'Sokin Zen darslari uchun yoqimli ovoz' },
];

const MALE_VOICE_KEYWORDS = [
  'keita',
  'otoya',
  'ichiro',
  'takumi',
  'hattori',
  'daichi',
  'naoki',
  'kenji',
  'jmc',
  'jmd',
  'neural2-c',
  'neural2-d',
  'standard-c',
  'standard-d',
  'wavenet-c',
  'wavenet-d',
  'male',
];

const FEMALE_ANIME_KEYWORDS = [
  'kyoko',
  'haruka',
  'ayumi',
  'sayaka',
  'nanami',
  'o-ren',
  'mizuki',
  'aoi',
  'mayu',
  'shiori',
  'jfa',
  'jfb',
  'female',
];

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeSpeakRequestId = 0;

const inFlightTts = new Map<string, Promise<Blob>>();
const memoryWavCache = new Map<string, Blob>();

export function stopCurrentPlayback(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
  }
}

function openAudioDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(AUDIO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE)) {
        db.createObjectStore(AUDIO_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function getCachedWav(cacheKey: string): Promise<Blob | null> {
  const mem = memoryWavCache.get(cacheKey);
  if (mem) return mem;

  const db = await openAudioDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(AUDIO_STORE, 'readonly');
    const req = tx.objectStore(AUDIO_STORE).get(cacheKey);
    req.onsuccess = () => {
      const res = req.result;
      if (res instanceof Blob) {
        memoryWavCache.set(cacheKey, res);
        resolve(res);
      } else {
        resolve(null);
      }
    };
    req.onerror = () => resolve(null);
  });
}

async function setCachedWav(cacheKey: string, blob: Blob): Promise<void> {
  if (memoryWavCache.size > 160) {
    const oldestKey = memoryWavCache.keys().next().value;
    if (oldestKey) memoryWavCache.delete(oldestKey);
  }
  memoryWavCache.set(cacheKey, blob);

  const db = await openAudioDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(AUDIO_STORE, 'readwrite');
    tx.objectStore(AUDIO_STORE).put(blob, cacheKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function hasRiffHeader(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  );
}

function pcm16ToWavBlob(pcmBytes: Uint8Array, sampleRate = 24000): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBytes.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Blob([buffer], { type: 'audio/wav' });
}

async function playAudioBlob(blob: Blob, speed = 1): Promise<void> {
  stopCurrentPlayback();
  const url = URL.createObjectURL(blob);
  activeAudioUrl = url;
  const audio = new Audio(url);
  audio.playbackRate = speed;
  activeAudio = audio;

  return new Promise((resolve, reject) => {
    audio.onended = () => {
      if (activeAudioUrl === url) {
        URL.revokeObjectURL(url);
        activeAudioUrl = null;
        activeAudio = null;
      }
      resolve();
    };
    audio.onerror = () => {
      if (activeAudioUrl === url) {
        URL.revokeObjectURL(url);
        activeAudioUrl = null;
        activeAudio = null;
      }
      reject(new Error('Audio ijro etilmadi'));
    };
    audio.play().catch((err) => {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        resolve();
      } else {
        reject(err);
      }
    });
  });
}

interface ServerTtsPayload {
  ok?: boolean;
  data?: string;
  mimeType?: string;
  message?: string;
}

async function fetchServerTtsAudio(
  text: string,
  voiceName: GeminiMaleVoice
): Promise<Blob> {
  const client = getSupabaseClient();
  let json: ServerTtsPayload | null = null;

  if (client) {
    try {
      const { data: sessionData } = await client.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      const cfgUrl = (client as unknown as { supabaseUrl?: string }).supabaseUrl;
      const cfgKey = (client as unknown as { supabaseKey?: string }).supabaseKey;
      if (cfgUrl && cfgKey) {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          apikey: cfgKey,
        };
        const bearerToken = accessToken || (cfgKey.split('.').length === 3 ? cfgKey : '');
        if (bearerToken) {
          headers.Authorization = `Bearer ${bearerToken}`;
        }

        const res = await fetch(`${cfgUrl}/functions/v1/tts`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ text, voice: voiceName }),
        });
        if (res.status !== 404 && res.status !== 503) {
          const parsed = (await res.json().catch(() => null)) as ServerTtsPayload | null;
          if (parsed && typeof parsed.ok === 'boolean') {
            json = parsed;
          }
        }
      }
    } catch {
      // fallback to /api/tts
    }
  }

  if (!json) {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice: voiceName }),
    });
    json = (await res.json()) as ServerTtsPayload;
  }

  if (!json?.ok || !json.data) {
    throw new Error(json?.message || 'TTS audio yaratilmadi');
  }

  const rawBytes = base64ToUint8Array(json.data);
  const mimeType = (json.mimeType || 'audio/wav').toLowerCase();
  if (hasRiffHeader(rawBytes) || mimeType.includes('wav')) {
    return new Blob([rawBytes], { type: 'audio/wav' });
  }
  if (mimeType.includes('mp3') || mimeType.includes('mpeg')) {
    return new Blob([rawBytes], { type: 'audio/mpeg' });
  }
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  return pcm16ToWavBlob(rawBytes, sampleRate);
}

function getOrFetchServerWav(text: string, voiceName: GeminiMaleVoice): Promise<Blob> {
  const cacheKey = `${voiceName}:${text}`;
  const existing = inFlightTts.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const cached = await getCachedWav(cacheKey);
    if (cached) return cached;
    const blob = await fetchServerTtsAudio(text, voiceName);
    await setCachedWav(cacheKey, blob);
    return blob;
  })().finally(() => {
    inFlightTts.delete(cacheKey);
  });

  inFlightTts.set(cacheKey, promise);
  return promise;
}

export function getJapaneseDeviceVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const all = window.speechSynthesis.getVoices();
  return all.filter((v) => v.lang.toLowerCase().startsWith('ja'));
}

function scoreMaleJapaneseVoice(voice: SpeechSynthesisVoice): number {
  const lower = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  let score = 0;
  if (MALE_VOICE_KEYWORDS.some((kw) => lower.includes(kw))) score += 50;
  if (FEMALE_ANIME_KEYWORDS.some((kw) => lower.includes(kw))) score -= 40;
  if (lower.includes('natural') || lower.includes('online') || lower.includes('google')) {
    score += 10;
  }
  return score;
}

export function pickBestDeviceVoice(preferredName?: string): {
  voice: SpeechSynthesisVoice | null;
  isExplicitlyMale: boolean;
} {
  const jaVoices = getJapaneseDeviceVoices();
  if (jaVoices.length === 0) return { voice: null, isExplicitlyMale: false };

  if (preferredName) {
    const exact = jaVoices.find((v) => v.name === preferredName);
    if (exact) {
      const lower = `${exact.name} ${exact.voiceURI}`.toLowerCase();
      return {
        voice: exact,
        isExplicitlyMale: MALE_VOICE_KEYWORDS.some((kw) => lower.includes(kw)),
      };
    }
  }

  const sorted = [...jaVoices].sort(
    (a, b) => scoreMaleJapaneseVoice(b) - scoreMaleJapaneseVoice(a)
  );
  const top = sorted[0];
  const topLower = `${top.name} ${top.voiceURI}`.toLowerCase();
  return {
    voice: top,
    isExplicitlyMale: MALE_VOICE_KEYWORDS.some((kw) => topLower.includes(kw)),
  };
}

function speakWithWebSpeech(
  text: string,
  preferredVoiceName?: string,
  speed = 1
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      reject(new Error('Brauzer ovozli talaffuzni qo‘llab-quvvatlamaydi'));
      return;
    }

    stopCurrentPlayback();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';

    const { voice, isExplicitlyMale } = pickBestDeviceVoice(preferredVoiceName);
    if (voice) {
      utterance.voice = voice;
    }
    utterance.pitch = isExplicitlyMale ? 0.96 : 0.92;
    utterance.rate = 0.95 * speed;

    const guardTimer = setTimeout(() => resolve(), 6000);
    utterance.onend = () => {
      clearTimeout(guardTimer);
      resolve();
    };
    utterance.onerror = () => {
      clearTimeout(guardTimer);
      resolve();
    };
    window.speechSynthesis.speak(utterance);
  });
}

export interface SpeakOptions {
  text: string;
  ttsMode: TtsMode;
  geminiVoice: GeminiMaleVoice;
  deviceVoice?: string;
  speed?: number;
}

export interface SpeakResult {
  engine: 'gemini-cache' | 'gemini-live' | 'webspeech';
}

export function prefetchJapaneseAudio(
  texts: string[],
  ttsMode: TtsMode = 'auto',
  geminiVoice: GeminiMaleVoice = 'Charon'
): void {
  if (ttsMode === 'webspeech') return;

  const unique = Array.from(new Set(texts.map((t) => t.trim()).filter(Boolean))).slice(0, 4);
  let idx = 0;

  const runNext = async () => {
    while (idx < unique.length) {
      const target = unique[idx++];
      const cacheKey = `${geminiVoice}:${target}`;
      if (memoryWavCache.has(cacheKey) || inFlightTts.has(cacheKey)) continue;
      try {
        const cached = await getCachedWav(cacheKey);
        if (!cached) {
          await getOrFetchServerWav(target, geminiVoice);
        }
      } catch {
        // Ignore silent background warmup errors
      }
    }
  };

  void Promise.all([runNext()]);
}

export async function speakJapanese({
  text,
  ttsMode,
  geminiVoice,
  deviceVoice,
  speed = 1,
}: SpeakOptions): Promise<SpeakResult> {
  const cleanText = text.trim();
  if (!cleanText) return { engine: 'webspeech' };

  const reqId = ++activeSpeakRequestId;
  const shouldTryGemini = ttsMode === 'gemini' || ttsMode === 'auto';

  if (shouldTryGemini) {
    const cacheKey = `${geminiVoice}:${cleanText}`;
    try {
      const mem = memoryWavCache.get(cacheKey);
      if (mem) {
        if (reqId !== activeSpeakRequestId) return { engine: 'gemini-cache' };
        await playAudioBlob(mem, speed);
        return { engine: 'gemini-cache' };
      }

      const cached = await getCachedWav(cacheKey);
      if (cached) {
        if (reqId !== activeSpeakRequestId) return { engine: 'gemini-cache' };
        await playAudioBlob(cached, speed);
        return { engine: 'gemini-cache' };
      }

      if (ttsMode === 'auto') {
        const hasLocalJa = getJapaneseDeviceVoices().length > 0;
        if (hasLocalJa) {
          void getOrFetchServerWav(cleanText, geminiVoice).catch(() => undefined);
          if (reqId !== activeSpeakRequestId) return { engine: 'webspeech' };
          await speakWithWebSpeech(cleanText, deviceVoice, speed);
          return { engine: 'webspeech' };
        }
      }

      const wavBlob = await getOrFetchServerWav(cleanText, geminiVoice);
      if (reqId !== activeSpeakRequestId) return { engine: 'gemini-live' };
      await playAudioBlob(wavBlob, speed);
      return { engine: 'gemini-live' };
    } catch {
      if (reqId !== activeSpeakRequestId) return { engine: 'webspeech' };
      await speakWithWebSpeech(cleanText, deviceVoice, speed);
      return { engine: 'webspeech' };
    }
  }

  await speakWithWebSpeech(cleanText, deviceVoice, speed);
  return { engine: 'webspeech' };
}
