import { GeminiMaleVoice, TtsMode } from '../types';

const AUDIO_DB_NAME = 'yapon_anki_audio_db';
const AUDIO_STORE = 'clips';
const WORKING_TTS_MODEL_KEY = 'nk_working_tts_model_v1';

export const GEMINI_MALE_VOICES: { id: GeminiMaleVoice; label: string; desc: string }[] = [
  { id: 'Charon', label: 'Charon — Vazmin erkak', desc: 'Past, jiddiy va tabiiy diktor ovozi' },
  { id: 'Orus', label: 'Orus — Aniq erkak', desc: 'Tiniq, qat’iy va ravon talaffuz' },
  { id: 'Fenrir', label: 'Fenrir — Jonli erkak', desc: 'Energiyali va tabiiy suhbat ohangi' },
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

// Deduped background fetches so prefetch + immediate flip share one request
const inFlightTts = new Map<string, Promise<Blob>>();
const memoryWavCache = new Map<string, Blob>();

function stopCurrentPlayback(): void {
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
  if (memoryWavCache.size > 120) {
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

/**
 * Wraps raw 16-bit mono PCM bytes from Gemini TTS into a valid WAV Blob.
 */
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

async function playWavBlob(blob: Blob, speed = 1): Promise<void> {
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

// Put known reliable Gemini preview TTS model first to avoid 404 roundtrip latency
const TTS_CANDIDATE_MODELS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
];

function getSavedWorkingTtsModel(): string | null {
  try {
    return localStorage.getItem(WORKING_TTS_MODEL_KEY);
  } catch {
    return null;
  }
}

function setSavedWorkingTtsModel(modelId: string): void {
  try {
    localStorage.setItem(WORKING_TTS_MODEL_KEY, modelId);
  } catch {
    // ignore
  }
}

async function fetchGeminiMaleTts(
  text: string,
  apiKey: string,
  voiceName: GeminiMaleVoice
): Promise<Blob> {
  const savedModel = getSavedWorkingTtsModel();
  const modelsToTry = savedModel
    ? [savedModel, ...TTS_CANDIDATE_MODELS.filter((m) => m !== savedModel)]
    : TTS_CANDIDATE_MODELS;

  let res: Response | null = null;
  for (const modelId of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelId
    )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    const attemptRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text }],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
        },
      }),
    });

    if (attemptRes.ok) {
      setSavedWorkingTtsModel(modelId);
      res = attemptRes;
      break;
    }

    if (attemptRes.status !== 404) {
      throw new Error(`Gemini TTS xatoligi: ${attemptRes.status}`);
    }
  }

  if (!res) {
    throw new Error('Gemini TTS modeli topilmadi');
  }

  const json = await res.json();
  const part = json?.candidates?.[0]?.content?.parts?.find(
    (p: { inlineData?: { data?: string; mimeType?: string } }) => p?.inlineData?.data
  );
  const inlineData = part?.inlineData;
  if (!inlineData?.data) {
    throw new Error('Gemini TTS audio qaytarmadi');
  }

  const mimeType: string = inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000';
  const rawBytes = base64ToUint8Array(inlineData.data);

  if (mimeType.includes('wav')) {
    return new Blob([rawBytes], { type: 'audio/wav' });
  }
  if (mimeType.includes('mp3') || mimeType.includes('mpeg')) {
    return new Blob([rawBytes], { type: 'audio/mpeg' });
  }

  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  return pcm16ToWavBlob(rawBytes, sampleRate);
}

function getOrFetchGeminiWav(
  text: string,
  apiKey: string,
  voiceName: GeminiMaleVoice
): Promise<Blob> {
  const cacheKey = `${voiceName}:${text}`;
  const existing = inFlightTts.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const cached = await getCachedWav(cacheKey);
    if (cached) return cached;
    const blob = await fetchGeminiMaleTts(text, apiKey, voiceName);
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

export function pickBestMaleDeviceVoice(preferredName?: string): {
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

    const { voice, isExplicitlyMale } = pickBestMaleDeviceVoice(preferredVoiceName);
    if (voice) {
      utterance.voice = voice;
    }
    utterance.pitch = isExplicitlyMale ? 0.96 : 0.85;
    utterance.rate = 0.94 * speed;

    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

export interface SpeakOptions {
  text: string;
  apiKey?: string;
  ttsMode: TtsMode;
  geminiVoice: GeminiMaleVoice;
  deviceVoice?: string;
  speed?: number;
}

export interface SpeakResult {
  engine: 'gemini-cache' | 'gemini-live' | 'webspeech';
}

/**
 * Silently warms the IndexedDB cache for upcoming words so flip-to-audio plays in <15ms ("darrov").
 */
export function prefetchJapaneseAudio(
  texts: string[],
  apiKey?: string,
  ttsMode: TtsMode = 'auto',
  geminiVoice: GeminiMaleVoice = 'Charon'
): void {
  const key = apiKey?.trim();
  if (!key || ttsMode === 'webspeech') return;

  const unique = Array.from(
    new Set(texts.map((t) => t.trim()).filter(Boolean))
  ).slice(0, 3);

  for (const t of unique) {
    const cacheKey = `${geminiVoice}:${t}`;
    if (memoryWavCache.has(cacheKey) || inFlightTts.has(cacheKey)) continue;
    void getOrFetchGeminiWav(t, key, geminiVoice).catch(() => {
      // Ignore silent prefetch errors
    });
  }
}

export async function speakJapanese({
  text,
  apiKey,
  ttsMode,
  geminiVoice,
  deviceVoice,
  speed = 1,
}: SpeakOptions): Promise<SpeakResult> {
  const cleanText = text.trim();
  if (!cleanText) return { engine: 'webspeech' };

  const reqId = ++activeSpeakRequestId;
  const shouldTryGemini =
    ttsMode === 'gemini' || (ttsMode === 'auto' && Boolean(apiKey?.trim()));

  if (shouldTryGemini && apiKey?.trim()) {
    const cacheKey = `${geminiVoice}:${cleanText}`;
    try {
      const mem = memoryWavCache.get(cacheKey);
      if (mem) {
        if (reqId !== activeSpeakRequestId) return { engine: 'gemini-cache' };
        await playWavBlob(mem, speed);
        return { engine: 'gemini-cache' };
      }

      const cached = await getCachedWav(cacheKey);
      if (cached) {
        if (reqId !== activeSpeakRequestId) return { engine: 'gemini-cache' };
        await playWavBlob(cached, speed);
        return { engine: 'gemini-cache' };
      }

      // In 'auto' mode, cap waiting at 1800ms so card flip NEVER feels sluggish;
      // if Gemini takes longer, start WebSpeech immediately while caching continues in background
      const fetchPromise = getOrFetchGeminiWav(cleanText, apiKey, geminiVoice);
      if (ttsMode === 'auto') {
        const timeoutToken = Symbol('timeout');
        const raceResult = await Promise.race([
          fetchPromise,
          new Promise<typeof timeoutToken>((resolve) =>
            setTimeout(() => resolve(timeoutToken), 1800)
          ),
        ]);

        if (reqId !== activeSpeakRequestId) return { engine: 'webspeech' };

        if (raceResult === timeoutToken) {
          await speakWithWebSpeech(cleanText, deviceVoice, speed);
          return { engine: 'webspeech' };
        }
        await playWavBlob(raceResult, speed);
        return { engine: 'gemini-live' };
      }

      const wavBlob = await fetchPromise;
      if (reqId !== activeSpeakRequestId) return { engine: 'gemini-live' };
      await playWavBlob(wavBlob, speed);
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
