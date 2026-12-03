import { Card, ExampleSentence, GeminiModel } from '../types';
import { DEFAULT_GEMINI_MODEL } from './storage';

export interface GeneratedCardData {
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
  examples: ExampleSentence[];
}

export interface AvailableModelInfo {
  id: string;
  displayName: string;
}

export const RECOMMENDED_MODELS: AvailableModelInfo[] = [
  { id: 'gemini-3.8-flash', displayName: 'gemini-3.8-flash (Eng aniq va sifatli)' },
  { id: 'gemini-3.5-flash-lite', displayName: 'gemini-3.5-flash-lite (Juda tez)' },
  { id: 'gemini-2.5-flash', displayName: 'gemini-2.5-flash (Ishonchli zaxira)' },
];

const SYSTEM_INSTRUCTION = `Sen professional yapon tili lug‘atshunosi va o‘qituvchisisiz. Berilgan har bir yaponcha so‘z uchun o‘zbek tilida xatosiz, ilmiy va amaliy Anki kartasi yarat.

QAT’IY SIFAT VA ANIQLIK QOIDALARI:
1. "kanji": Foydalanuvchi bergan so‘z shaklini saqla (agar kana kiritilgan bo‘lsa, uning eng ko‘p ishlatiladigan rasmiy kanji shaklini ber; agar kanji berilgan bo‘lsa, o‘zgartirmay aynan o‘zini qoldir).
2. "reading": FAQAT rasmiy, lug‘aviy hiragana/katakana o‘qilishini yoz (romaji, kanji yoki izoh aralashtirma!). Istisno o‘qilishlar (jukujikun, rendaku, kun'yomi/on'yomi aralashmalari) ni ikki marta tekshir!
   - Misol xatolardan saqlan: 自由の女神 = "じゆうのめがみ" (❌ "めがしん" EMAS!), 女神 = "めがみ", 大人 = "おとな", 今日 = "きょう", 友達 = "ともだち", 田舎 = "いなか".
3. "meaning": Yaponcha so‘zning eng aniq, adabiy va tabiiy O‘ZBEKCHA ma’nosini yoz (1–3 ta aniq ma’no). Boshqa so‘z bilan adashtirma va noto‘g‘ri ma’nodosh so‘z qo‘shma!
   - Misol: 鬼 (おに) = "ajina, iblis, dev" (❌ aslo "diyor" emas!); 自由の女神 = "Ozodlik ma'budasi (Ozodlik haykali)".
4. "mnemonic": Kanjining haqiqiy tarkibiy qismlari (radikallari) yoki so‘zning haqiqiy ma’no qismlariga tayanib, eslab qolishga yordam beradigan qisqa, mantiqiy o‘zbekcha hikoya yoz. Haqiqiy bo‘lmagan radikallar to‘qima!
5. "note": So‘z turkumi (masalan: fe'l, な-sifat, ot), uslubi (rasmiy/og‘zaki) yoki o‘xshash yaponcha so‘zlardan muhim farqini 1–2 jumlada yoz.
6. "exampleJa", "exampleReading", "exampleUz": JUKUGO RO‘YXATI TUZMA! Buning o‘rniga aynan shu kanji/so‘z ishtirok etgan 1 ta TABIIY, kundalik hayotda ishlatiladigan jonli yaponcha gap tuz:
   - "exampleJa": Tabiiy yaponcha gap (berilgan so‘z albatta qatnashsin).
   - "exampleReading": Shu gapning to‘liq va aniq hiragana/katakana o‘qilishi (kanji qolmasin).
   - "exampleUz": Gapning ravon o‘zbekcha tarjimasi.`;

const CARD_SCHEMA = {
  type: 'OBJECT',
  properties: {
    kanji: { type: 'STRING' },
    reading: { type: 'STRING' },
    meaning: { type: 'STRING' },
    mnemonic: { type: 'STRING' },
    note: { type: 'STRING' },
    exampleJa: { type: 'STRING' },
    exampleReading: { type: 'STRING' },
    exampleUz: { type: 'STRING' },
  },
  required: [
    'kanji',
    'reading',
    'meaning',
    'mnemonic',
    'note',
    'exampleJa',
    'exampleReading',
    'exampleUz',
  ],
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
    return 'Gemini API kaliti noto‘g‘ri. Sozlamalar dan tekshiring.';
  }
  if (status === 401 || status === 403) {
    return 'Gemini API kalitiga ruxsat berilmadi. Kalitni Sozlamalar da yangilang.';
  }
  if (status === 429) {
    return 'Gemini bepul limiti vaqtincha to‘ldi (429). Biroz kuting va qayta urinib ko‘ring.';
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return `Gemini serveri hozir vaqtincha band (${status}). Bir necha soniyadan so‘ng qayta urinib ko‘ring.`;
  }
  if (status === 404) {
    return 'Tanlangan Gemini modeli mavjud emas (404). Sozlamalar dan «Modellar ro‘yxatini yangilash» ni bosing.';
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

function cleanKanaReading(raw: string): string {
  // Remove accidental romaji parentheses or extra annotations like "おに (oni)"
  return raw
    .replace(/\([^)]*[a-zA-Z]+[^)]*\)/g, '')
    .replace(/[a-zA-Z]/g, '')
    .trim();
}

function normalizeCardItem(item: Record<string, unknown>): GeneratedCardData {
  const exampleJa = String(item.exampleJa || '').trim();
  const exampleReading = String(item.exampleReading || '').trim();
  const exampleUz = String(item.exampleUz || '').trim();

  const examples: ExampleSentence[] = exampleJa
    ? [{ ja: exampleJa, reading: exampleReading, uz: exampleUz }]
    : [];

  return {
    kanji: String(item.kanji || '').trim(),
    reading: cleanKanaReading(String(item.reading || '')),
    meaning: String(item.meaning || '').trim(),
    mnemonic: String(item.mnemonic || '').trim(),
    note: String(item.note || '').trim(),
    examples,
  };
}

function buildGenerationConfig(activeModel: string, includeThinkingConfig: boolean) {
  const base: Record<string, unknown> = {
    temperature: 0.15,
    responseMimeType: 'application/json',
    responseSchema: BATCH_RESPONSE_SCHEMA,
  };

  if (includeThinkingConfig) {
    const m = activeModel.toLowerCase();
    // Keep non-zero thinking so irregular readings & exact Uzbek translations are verified
    if (m.includes('flash-lite')) {
      base.thinkingConfig = { thinkingLevel: 'low' };
    } else if (m.includes('3.8-flash') || m.includes('3.7-flash') || m.includes('gemini-3')) {
      base.thinkingConfig = { thinkingLevel: 'medium' };
    } else if (m.includes('2.5')) {
      base.thinkingConfig = { thinkingBudget: 1024 };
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

  const priorityOrder = [
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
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

async function callGeminiBatchEndpoint(
  userPrompt: string,
  apiKey: string,
  model: GeminiModel,
  onRetryNotice?: (message: string) => void,
  externalSignal?: AbortSignal,
  onModelResolved?: (resolvedModel: string) => void
): Promise<GeneratedCardData[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Avval Sozlamalar bo‘limida Gemini API kalitini kiriting.');
  }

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
              parts: [{ text: userPrompt }],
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
          // ignore
        }
      }

      if (
        res.status === 400 &&
        useThinkingConfig &&
        errText.toLowerCase().includes('thinking')
      ) {
        useThinkingConfig = false;
        continue;
      }

      if (RETRYABLE_STATUSES.has(res.status) && attempt < maxAttempts) {
        if (res.status === 503 && activeModel !== 'gemini-2.5-flash' && attempt >= 2) {
          activeModel = 'gemini-2.5-flash';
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

    return parsed
      .map((item) => normalizeCardItem(item as Record<string, unknown>))
      .filter((c) => Boolean(c.kanji));
  }

  throw new Error('Gemini serveri band. Birozdan so‘ng qayta urinib ko‘ring.');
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
  if (words.length === 0) return [];

  const numberedList = words.map((w, i) => `${i + 1}. ${w}`).join('\n');
  const prompt = `Quyidagi ${words.length} ta yaponcha so‘z uchun tartibni buzmasdan, har birining o‘qilishi (kana) va o‘zbekcha tarjimasini sinchiklab tekshirib Anki kartalari yarat:\n${numberedList}`;

  const cards = await callGeminiBatchEndpoint(
    prompt,
    apiKey,
    model,
    onRetryNotice,
    externalSignal,
    onModelResolved
  );

  onCardsReceived?.(cards);
  return cards;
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

/**
 * Re-verifies existing cards (fixes AI reading/meaning hallucinations & upgrades Jukugo -> natural sentence)
 * while keeping card IDs and SM-2 progress completely intact.
 */
export async function auditAndFixCardsWithGemini(
  cardsToFix: Card[],
  apiKey: string,
  model: GeminiModel,
  onBatchFixed?: (updatedBatch: Card[]) => void,
  onProgress?: (done: number, total: number) => void,
  externalSignal?: AbortSignal,
  onModelResolved?: (resolvedModel: string) => void
): Promise<Card[]> {
  if (cardsToFix.length === 0) return [];

  const CHUNK_SIZE = 6;
  const updatedAll: Card[] = [];

  for (let i = 0; i < cardsToFix.length; i += CHUNK_SIZE) {
    if (externalSignal?.aborted) {
      throw new CancelledError();
    }
    if (i > 0) {
      await sleep(400, externalSignal);
    }

    const chunk = cardsToFix.slice(i, i + CHUNK_SIZE);
    const itemsPrompt = chunk
      .map(
        (c, idx) =>
          `${idx + 1}. So‘z: "${c.kanji}" | Hozirgi o‘qilish: "${c.reading}" | Hozirgi tarjima: "${c.meaning}"`
      )
      .join('\n');

    const prompt = `Quyidagi mavjud ${chunk.length} ta kartani diqqat bilan audit qil:
1) Agar o‘qilish (kana) xato bo‘lsa (masalan "じゆうのめがしん" kabi noto‘g‘ri on'yomi/kun'yomi), TO‘G‘RI yaponcha kana o‘qilishiga tuzat!
2) Agar o‘zbekcha ma’nosi noaniq yoki xato so‘z aralashgan bo‘lsa (masalan "diyor" kabi noto‘g‘ri so‘z), eng aniq o‘zbekcha tarjimaga tuzat!
3) Jukugo o‘rniga shu so‘z ishlatilgan TABIIY yaponcha gap, to‘liq kana o‘qilishi va o‘zbekcha tarjimasini yoz!
Tartibni saqla (aynan ${chunk.length} ta obyekt qaytar):
${itemsPrompt}`;

    const results = await callGeminiBatchEndpoint(
      prompt,
      apiKey,
      model,
      undefined,
      externalSignal,
      onModelResolved
    );

    const nowIso = new Date().toISOString();
    const mergedBatch: Card[] = [];

    chunk.forEach((orig, idx) => {
      const matched =
        results.find((r) => r.kanji === orig.kanji) || results[idx];
      if (matched) {
        mergedBatch.push({
          ...orig,
          kanji: orig.kanji, // preserve user's headword
          reading: matched.reading || orig.reading,
          meaning: matched.meaning || orig.meaning,
          mnemonic: matched.mnemonic || orig.mnemonic,
          note: matched.note || orig.note,
          examples: matched.examples,
          compounds: matched.examples.map(
            (ex) => `EX|${JSON.stringify(ex)}`
          ),
          updatedAt: nowIso,
        });
      }
    });

    if (mergedBatch.length > 0) {
      updatedAll.push(...mergedBatch);
      onBatchFixed?.(mergedBatch);
    }

    onProgress?.(Math.min(cardsToFix.length, i + chunk.length), cardsToFix.length);
  }

  return updatedAll;
}
