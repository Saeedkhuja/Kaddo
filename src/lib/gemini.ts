import { GeminiModel, StorySentence, StoryStyle } from '../types';
import { DEFAULT_GEMINI_MODEL } from './storage';

export interface GeneratedCardData {
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
  compounds: string[];
}

export interface AvailableModelInfo {
  id: string;
  displayName: string;
}

export const RECOMMENDED_MODELS: AvailableModelInfo[] = [
  { id: 'gemini-3.8-flash', displayName: 'gemini-3.8-flash (Eng sifatli va tez)' },
  { id: 'gemini-3.5-flash-lite', displayName: 'gemini-3.5-flash-lite (Juda tez, yengil)' },
  { id: 'gemini-3.1-flash-lite', displayName: 'gemini-3.1-flash-lite (Tezkor zaxira)' },
];

const SYSTEM_INSTRUCTION =
  "Sen yapon tili o‘qituvchisisan. Berilgan har bir yaponcha so‘z uchun o‘zbek tilida Anki kartasi yarat. Har bir obyektda kanji, reading (faqat hiragana/katakana), meaning (aniq o‘zbekcha tarjima), mnemonic (kanjini radikallarga ajratib, eslab qolish uchun qisqa va jonli o‘zbekcha hikoya), note (o‘xshash yaponcha so‘zlardan farqi yoki ishlatilish o‘rni) va compounds (2–3 ta eng foydali qo‘shma so‘z — So‘z (o‘zbekcha ma’nosi) formatida) bo‘lsin.";

const CARD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    kanji: { type: 'STRING' },
    reading: { type: 'STRING' },
    meaning: { type: 'STRING' },
    mnemonic: { type: 'STRING' },
    note: { type: 'STRING' },
    compounds: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['kanji', 'reading', 'meaning', 'mnemonic', 'note', 'compounds'],
};

const BATCH_RESPONSE_SCHEMA = {
  type: 'ARRAY',
  items: CARD_SCHEMA,
};

export class CancelledError extends Error {
  constructor() {
    super('Jarayon foydalanuvchi tomonidan to‘xtatildi.');
    this.name = 'CancelledError';
  }
}

function mapGeminiError(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  if (status === 400 && (lower.includes('api key') || lower.includes('api_key'))) {
    return 'Gemini API kaliti noto‘g‘ri. ⚙️ Sozlamalar dan tekshiring.';
  }
  if (status === 401 || status === 403) {
    return 'Gemini API kalitiga ruxsat berilmadi. Kalitni ⚙️ Sozlamalar da yangilang.';
  }
  if (status === 429) {
    return 'Gemini bepul limiti vaqtincha to‘ldi (429). «Tezkor (12 tadan)» rejimiga o‘ting yoki 1 daqiqa kuting.';
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return `Gemini serveri hozir vaqtincha band (${status}). Bir necha soniyadan so‘ng qayta urinib ko‘ring.`;
  }
  if (status === 404) {
    return 'Tanlangan Gemini modeli mavjud emas (404). ⚙️ Sozlamalar dan «Modellar ro‘yxatini yangilash» ni bosing.';
  }
  return `Gemini API xatoligi (${status}). Internet va API kalitni tekshiring.`;
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CancelledError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new CancelledError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function normalizeCardItem(item: Record<string, unknown>): GeneratedCardData {
  return {
    kanji: String(item.kanji || '').trim(),
    reading: String(item.reading || '').trim(),
    meaning: String(item.meaning || '').trim(),
    mnemonic: String(item.mnemonic || '').trim(),
    note: String(item.note || '').trim(),
    compounds: Array.isArray(item.compounds)
      ? item.compounds.map((c: unknown) => String(c).trim()).filter(Boolean).slice(0, 4)
      : [],
  };
}

function buildGenerationConfig(activeModel: string, includeThinkingConfig: boolean) {
  const base: Record<string, unknown> = {
    temperature: 0.4,
    responseMimeType: 'application/json',
    responseSchema: BATCH_RESPONSE_SCHEMA,
  };

  if (includeThinkingConfig) {
    const m = activeModel.toLowerCase();
    if (m.includes('flash-lite')) {
      base.thinkingConfig = { thinkingLevel: 'minimal' };
    } else if (m.includes('3.8-flash') || m.includes('3.7-flash') || m.includes('gemini-3')) {
      base.thinkingConfig = { thinkingLevel: 'low' };
    } else if (m.includes('2.5')) {
      base.thinkingConfig = { thinkingBudget: 0 };
    }
  }

  return base;
}

/**
 * Fetches live active text-generation models supported by the user's Gemini API key.
 */
export async function fetchAvailableGeminiModels(
  apiKey: string
): Promise<AvailableModelInfo[]> {
  const key = apiKey.trim();
  if (!key) return RECOMMENDED_MODELS;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
  );
  if (!res.ok) {
    throw new Error(`Modellar ro‘yxatini olib bo‘lmadi (${res.status}).`);
  }

  const json = await res.json();
  const rawModels = Array.isArray(json?.models) ? json.models : [];

  const filtered: AvailableModelInfo[] = rawModels
    .filter((m: Record<string, unknown>) => {
      const name = String(m.name || '').replace(/^models\//, '').toLowerCase();
      const methods = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      if (!methods.includes('generateContent')) return false;
      if (!name.includes('gemini')) return false;
      if (
        name.includes('tts') ||
        name.includes('embedding') ||
        name.includes('image') ||
        name.includes('imagen') ||
        name.includes('veo') ||
        name.includes('robotics') ||
        name.includes('computer-use')
      ) {
        return false;
      }
      return true;
    })
    .map((m: Record<string, unknown>) => {
      const id = String(m.name || '').replace(/^models\//, '');
      const title = String(m.displayName || id);
      return { id, displayName: `${id} (${title})` };
    });

  // Sort preferred flash models to the top
  const priorityOrder = [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'flash-lite',
    'flash',
  ];

  filtered.sort((a, b) => {
    const score = (id: string) => {
      const idx = priorityOrder.findIndex((p) => id.toLowerCase().includes(p));
      return idx === -1 ? 99 : idx;
    };
    return score(a.id) - score(b.id);
  });

  return filtered.length > 0 ? filtered : RECOMMENDED_MODELS;
}

export async function generateCardsBatchWithGemini(
  words: string[],
  apiKey: string,
  model: GeminiModel,
  onCardsReceived?: (cards: GeneratedCardData[]) => void,
  onRetryNotice?: (message: string) => void,
  externalSignal?: AbortSignal,
  onModelResolved?: (resolvedModel: string) => void
): Promise<GeneratedCardData[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Avval ⚙️ Sozlamalar bo‘limida Gemini API kalitini kiriting.');
  }
  if (words.length === 0) {
    return [];
  }

  const prompt = `Quyidagi yaponcha so‘z(lar) uchun o‘zbek tilida Anki kartalari yarat: ${words.join(', ')}`;
  let activeModel = (model || DEFAULT_GEMINI_MODEL).trim().replace(/^models\//, '');
  let useThinkingConfig = true;
  let triedModelDiscovery = false;
  const maxAttempts = 6;
  const retryDelaysSec = [3, 6, 12, 20, 32];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (externalSignal?.aborted) {
      throw new CancelledError();
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      activeModel
    )}:generateContent?key=${encodeURIComponent(key)}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort('timeout'), 45000);
    const onExternalAbort = () => controller.abort('cancelled');
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_INSTRUCTION }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: buildGenerationConfig(activeModel, useThinkingConfig),
        }),
      });
    } catch (err) {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);

      if (externalSignal?.aborted) {
        throw new CancelledError();
      }
      if (attempt < maxAttempts) {
        const waitSec = retryDelaysSec[attempt - 1] ?? 10;
        onRetryNotice?.(
          `Aloqa sekinlashdi, ${waitSec} soniyadan keyin qayta urinilmoqda (${attempt}/${maxAttempts - 1})...`
        );
        await sleep(waitSec * 1000, externalSignal);
        continue;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Gemini javobi 45 soniyada kelmadi. Internetni tekshirib qayta urining.');
      }
      throw new Error('Tarmoq xatoligi: Internet aloqasini tekshiring.');
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');

      // Self-heal on 404 by discovering live models from Google API
      if (res.status === 404 && !triedModelDiscovery) {
        triedModelDiscovery = true;
        try {
          onRetryNotice?.('Faol Gemini modeli avtomatik aniqlanmoqda...');
          const liveModels = await fetchAvailableGeminiModels(key);
          const candidate =
            liveModels.find((m) => m.id !== activeModel)?.id || liveModels[0]?.id;
          if (candidate && candidate !== activeModel) {
            activeModel = candidate;
            useThinkingConfig = true;
            onModelResolved?.(candidate);
            continue;
          }
        } catch {
          // ignore discovery error and surface original 404
        }
      }

      // Fallback if thinkingConfig is rejected by a model/endpoint variant
      if (
        res.status === 400 &&
        useThinkingConfig &&
        errText.toLowerCase().includes('thinking')
      ) {
        useThinkingConfig = false;
        continue;
      }

      if (RETRYABLE_STATUSES.has(res.status) && attempt < maxAttempts) {
        if (res.status === 503 && activeModel !== 'gemini-3.5-flash-lite' && attempt >= 2) {
          activeModel = 'gemini-3.5-flash-lite';
        }
        const retryAfterHeader = Number(res.headers.get('Retry-After'));
        const waitSec =
          Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
            ? Math.min(62, Math.ceil(retryAfterHeader))
            : (retryDelaysSec[attempt - 1] ?? 15);

        const reasonLabel =
          res.status === 429 ? 'Limit kutish (429)' : `Server band (${res.status})`;
        onRetryNotice?.(`${reasonLabel}: ${waitSec} soniyadan keyin avtomatik davom etadi...`);
        await sleep(waitSec * 1000, externalSignal);
        continue;
      }
      throw new Error(mapGeminiError(res.status, errText));
    }

    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText || typeof rawText !== 'string') {
      if (attempt < maxAttempts) {
        onRetryNotice?.('Bo‘sh javob keldi, qayta urinilmoqda...');
        await sleep(2000, externalSignal);
        continue;
      }
      throw new Error('Gemini javobi bo‘sh keldi. Qaytadan urinib ko‘ring.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      if (attempt < maxAttempts) {
        onRetryNotice?.('Format xatosi, qayta urinilmoqda...');
        await sleep(2000, externalSignal);
        continue;
      }
      throw new Error('Gemini JSON formatini o‘qib bo‘lmadi. Qayta urinib ko‘ring.');
    }

    if (!Array.isArray(parsed)) {
      throw new Error('Gemini kutilmagan formatda javob qaytardi.');
    }

    const cards = parsed
      .map((item) => normalizeCardItem(item as Record<string, unknown>))
      .filter((c) => Boolean(c.kanji));

    onCardsReceived?.(cards);
    return cards;
  }

  throw new Error('Gemini serveri band. Birozdan so‘ng qayta urinib ko‘ring.');
}

export async function generateSingleCardWithGemini(
  word: string,
  apiKey: string,
  model: GeminiModel,
  onModelResolved?: (resolvedModel: string) => void
): Promise<GeneratedCardData> {
  const results = await generateCardsBatchWithGemini(
    [word.trim()],
    apiKey,
    model,
    undefined,
    undefined,
    undefined,
    onModelResolved
  );
  if (!results[0]) {
    throw new Error('Karta yaratib bo‘lmadi.');
  }
  return results[0];
}

export interface GeneratedStoryResult {
  titleJa: string;
  titleUz: string;
  sentences: StorySentence[];
  usedWords: string[];
}

const STORY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    titleJa: { type: 'STRING' },
    titleUz: { type: 'STRING' },
    usedWords: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    sentences: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          ja: { type: 'STRING' },
          reading: { type: 'STRING' },
          uz: { type: 'STRING' },
        },
        required: ['ja', 'reading', 'uz'],
      },
    },
  },
  required: ['titleJa', 'titleUz', 'usedWords', 'sentences'],
};

export async function generateMiniStoryWithGemini(
  words: { kanji: string; meaning: string }[],
  style: StoryStyle,
  apiKey: string,
  model: GeminiModel,
  onModelResolved?: (resolvedModel: string) => void
): Promise<GeneratedStoryResult> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Avval ⚙️ Sozlamalar bo‘limida Gemini API kalitini kiriting.');
  }
  if (words.length === 0) {
    throw new Error('Hikoya yaratish uchun lug‘atda kamida 1 ta so‘z bo‘lishi kerak.');
  }

  const wordListText = words
    .slice(0, 12)
    .map((w) => `${w.kanji} (${w.meaning})`)
    .join(', ');

  const styleInstruction =
    style === 'news'
      ? "Zamonaviy Yaponiya yoki Tokio hayoti haqida 5–6 ta gapdan iborat qisqa, tushunarli mini-yangilik (NHK Web Easy uslubida) yoz."
      : "Qiziqarli, jonli va biroz sirli (masalan, tungi Tokio yoki kundalik sarguzasht ruhidagi) 5–6 ta gapdan iborat qisqa mini-hikoya yoz.";

  const systemPrompt =
    "Sen yapon tili o‘qituvchisisian. Foydalanuvchi yodlayotgan yaponcha so‘zlardan iloji boricha ko‘prog‘ini tabiiy ravishda ishlatib, aynan 5 yoki 6 ta gapdan iborat o‘qishga qulay yaponcha matn tuz. Har bir gap uchun: `ja` (tabiiy yaponcha gap), `reading` (o‘sha gapning to‘liq hiragana/katakana o‘qilishi) va `uz` (aniq o‘zbekcha tarjimasi) ber.";

  const userPrompt = `${styleInstruction}\nIshlatilishi kerak bo‘lgan so‘zlar: ${wordListText}`;

  let activeModel = (model || DEFAULT_GEMINI_MODEL).trim().replace(/^models\//, '');
  let useThinkingConfig = true;
  let triedDiscovery = false;

  for (let attempt = 1; attempt <= 4; attempt++) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      activeModel
    )}:generateContent?key=${encodeURIComponent(key)}`;

    const genConfig: Record<string, unknown> = {
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: STORY_RESPONSE_SCHEMA,
    };

    if (useThinkingConfig) {
      const m = activeModel.toLowerCase();
      if (m.includes('flash-lite')) {
        genConfig.thinkingConfig = { thinkingLevel: 'minimal' };
      } else if (m.includes('3.8-flash') || m.includes('3.7-flash') || m.includes('gemini-3')) {
        genConfig.thinkingConfig = { thinkingLevel: 'low' };
      } else if (m.includes('2.5')) {
        genConfig.thinkingConfig = { thinkingBudget: 0 };
      }
    }

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: genConfig,
        }),
      });
    } catch {
      if (attempt < 4) {
        await sleep(2500);
        continue;
      }
      throw new Error('Tarmoq xatoligi: Internet aloqasini tekshiring.');
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 404 && !triedDiscovery) {
        triedDiscovery = true;
        try {
          const live = await fetchAvailableGeminiModels(key);
          const candidate = live.find((m) => m.id !== activeModel)?.id || live[0]?.id;
          if (candidate && candidate !== activeModel) {
            activeModel = candidate;
            useThinkingConfig = true;
            onModelResolved?.(candidate);
            continue;
          }
        } catch {
          // ignore
        }
      }
      if (res.status === 400 && useThinkingConfig && errText.toLowerCase().includes('thinking')) {
        useThinkingConfig = false;
        continue;
      }
      if (RETRYABLE_STATUSES.has(res.status) && attempt < 4) {
        await sleep(attempt * 3000);
        continue;
      }
      throw new Error(mapGeminiError(res.status, errText));
    }

    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Gemini bo‘sh javob qaytardi. Qayta urinib ko‘ring.');
    }

    const parsed = JSON.parse(rawText) as Partial<GeneratedStoryResult>;
    const sentences = Array.isArray(parsed.sentences)
      ? parsed.sentences
          .map((s) => ({
            ja: String(s.ja || '').trim(),
            reading: String(s.reading || '').trim(),
            uz: String(s.uz || '').trim(),
          }))
          .filter((s) => s.ja)
      : [];

    if (sentences.length === 0) {
      throw new Error('Hikoya gaplari yaratilmadi. Qayta urining.');
    }

    return {
      titleJa: String(parsed.titleJa || '今日の物語').trim(),
      titleUz: String(parsed.titleUz || 'Bugungi hikoya').trim(),
      sentences,
      usedWords: Array.isArray(parsed.usedWords)
        ? parsed.usedWords.map((w) => String(w).trim()).filter(Boolean)
        : [],
    };
  }

  throw new Error('Hikoya yaratib bo‘lmadi. Birozdan so‘ng qayta urining.');
}
