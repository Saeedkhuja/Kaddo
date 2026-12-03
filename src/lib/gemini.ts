import { GoogleGenAI } from '@google/genai';
import { Card, ExampleSentence, GeminiModel } from '../types';
import { DEFAULT_GEMINI_MODEL, isDeprecatedGeminiModel, normalizeGeminiModel } from './storage';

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
  { id: 'gemini-4-hydrogen', displayName: 'gemini-4-hydrogen (Tavsiya etilgan: tez va aniq)' },
  { id: 'gemini-3.5-flash-lite', displayName: 'gemini-3.5-flash-lite (Eng tezkor batch uchun)' },
  { id: 'gemini-4-argon', displayName: 'gemini-4-argon (Chuqur lingvistik tahlil)' },
  { id: 'gemini-3.8-flash', displayName: 'gemini-3.8-flash (Ishonchli muqobil)' },
];

const SYSTEM_INSTRUCTION = `Sen professional yapon tili lug‘atshunosi va o‘qituvchisisiz. Berilgan har bir yaponcha so‘z uchun o‘zbek tilida xatosiz, ilmiy va amaliy Anki kartasi yarat.

QAT’IY SIFAT VA ANIQLIK QOIDALARI:
1. "kanji": Foydalanuvchi bergan so‘z shaklini saqla (agar faqat kana kiritilgan bo‘lsa, uning eng ko‘p ishlatiladigan rasmiy kanji shaklini ber; agar kanji berilgan bo‘lsa, o‘zgartirmay aynan o‘zini qoldir).
2. "reading": FAQAT rasmiy, lug‘aviy hiragana/katakana o‘qilishini yoz (romaji, kanji yoki izoh aralashtirma!). Istisno o‘qilishlar (jukujikun, rendaku, kun'yomi/on'yomi aralashmalari) ni ikki marta tekshir!
   - Misol xatolardan saqlan: 自由の女神 = "じゆうのめがみ" (❌ "めがしん" EMAS!), 女神 = "めがみ", 大人 = "おとな", 今日 = "きょう", 友達 = "ともだち", 田舎 = "いなか".
3. "meaning": Yaponcha so‘zning eng aniq, adabiy va tabiiy O‘ZBEKCHA ma’nosini yoz (1–3 ta aniq ma’no). Boshqa so‘z bilan adashtirma va noto‘g‘ri ma’nodosh so‘z qo‘shma!
4. "mnemonic": Kanjining haqiqiy tarkibiy qismlari (radikallari) yoki so‘zning haqiqiy ma’no qismlariga tayanib, eslab qolishga yordam beradigan qisqa, mantiqiy o‘zbekcha hikoya yoz. Haqiqiy bo‘lmagan radikallar to‘qima!
5. "note": So‘z turkumi (masalan: fe'l, な-sifat, ot), uslubi (rasmiy/og‘zaki) yoki o‘xshash yaponcha so‘zlardan muhim farqini 1–2 jumlada yoz.
6. "exampleJa", "exampleReading", "exampleUz": JUKUGO RO‘YXATI TUZMA! Buning o‘rniga aynan shu kanji/so‘z ishtirok etgan 1 ta TABIIY, kundalik hayotda ishlatiladigan jonli yaponcha gap tuz:
   - "exampleJa": Tabiiy yaponcha gap (berilgan so‘z albatta qatnashsin).
   - "exampleReading": Shu gapning to‘liq va aniq hiragana/katakana o‘qilishi (kanji qolmasin).
   - "exampleUz": Gapning ravon o‘zbekcha tarjimasi.`;

const CARD_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    kanji: { type: 'string' },
    reading: { type: 'string' },
    meaning: { type: 'string' },
    mnemonic: { type: 'string' },
    note: { type: 'string' },
    exampleJa: { type: 'string' },
    exampleReading: { type: 'string' },
    exampleUz: { type: 'string' },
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
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: CARD_ITEM_SCHEMA,
    },
  },
  required: ['items'],
};

export class CancelledError extends Error {
  constructor() {
    super('Jarayon foydalanuvchi tomonidan to‘xtatildi.');
    this.name = 'CancelledError';
  }
}

function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const obj = err as { status?: unknown; statusCode?: unknown; message?: unknown };
  if (typeof obj.status === 'number') return obj.status;
  if (typeof obj.statusCode === 'number') return obj.statusCode;
  const msg = typeof obj.message === 'string' ? obj.message : '';
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

function mapGeminiError(err: unknown): string {
  const status = extractHttpStatus(err);
  const rawMsg = err instanceof Error ? err.message : String(err || '');
  const lower = rawMsg.toLowerCase();

  if (status === 400 && (lower.includes('api key') || lower.includes('api_key'))) {
    return 'Gemini API kaliti noto‘g‘ri. Sozlamalar dan tekshiring.';
  }
  if (status === 401 || status === 403 || lower.includes('permission denied')) {
    return 'Gemini API kalitiga ruxsat berilmadi. Kalitni Sozlamalar da yangilang.';
  }
  if (status === 429 || lower.includes('resource exhausted') || lower.includes('quota')) {
    return 'Gemini bepul limiti vaqtincha to‘ldi (429). Biroz kuting va qayta urinib ko‘ring.';
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return `Gemini serveri hozir vaqtincha band (${status}). Bir necha soniyadan so‘ng qayta urinib ko‘ring.`;
  }
  if (status === 404) {
    return 'Tanlangan Gemini modeli mavjud emas (404). Sozlamalar dan «Modellar ro‘yxatini yangilash» ni bosing.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Tarmoq xatoligi: Internet aloqasini tekshiring.';
  }
  return `Gemini API xatoligi${status ? ` (${status})` : ''}. Kalit va internetni tekshiring.`;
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
  return raw
    .replace(/\([^)]*[a-zA-Z]+[^)]*\)/g, '')
    .replace(/[a-zA-Z]/g, '')
    .trim();
}

function normalizeCardItem(item: Record<string, unknown>): GeneratedCardData {
  const exampleJa = String(item.exampleJa || '').trim();
  const exampleReading = cleanKanaReading(String(item.exampleReading || ''));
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

function getThinkingLevelForModel(modelId: string): 'minimal' | 'low' | undefined {
  const m = modelId.toLowerCase();
  if (m.includes('flash-lite') || m.includes('3.6-flash') || m.includes('3-flash')) {
    return 'minimal';
  }
  if (m.includes('gemini-4-') || m.includes('3.8-flash') || m.includes('3.7-flash')) {
    return 'low';
  }
  return undefined;
}

function parseJsonResponseSafe(rawText: string): unknown {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(stripped);
  } catch {
    const objStart = stripped.indexOf('{');
    const objEnd = stripped.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(stripped.slice(objStart, objEnd + 1));
      } catch {
        // continue to array fallback
      }
    }
    const arrStart = stripped.indexOf('[');
    const arrEnd = stripped.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      return JSON.parse(stripped.slice(arrStart, arrEnd + 1));
    }
    throw new Error('JSON parse failed');
  }
}

/**
 * Lists current non-deprecated text Gemini models using official @google/genai SDK.
 */
export async function fetchAvailableGeminiModels(apiKey: string): Promise<AvailableModelInfo[]> {
  const key = apiKey.trim();
  if (!key) return RECOMMENDED_MODELS;

  const ai = new GoogleGenAI({ apiKey: key });
  const pager = await ai.models.list({ config: { pageSize: 100 } });

  const collected: AvailableModelInfo[] = [];
  for await (const m of pager) {
    const id = String(m.name || '').replace(/^models\//, '');
    const lower = id.toLowerCase();
    if (!lower.includes('gemini')) continue;
    if (isDeprecatedGeminiModel(id)) continue;
    if (
      lower.includes('tts') ||
      lower.includes('embedding') ||
      lower.includes('image') ||
      lower.includes('imagen') ||
      lower.includes('veo') ||
      lower.includes('lyria') ||
      lower.includes('omni') ||
      lower.includes('transcribe') ||
      lower.includes('decision') ||
      lower.includes('robotics') ||
      lower.includes('computer-use') ||
      lower.includes('live')
    ) {
      continue;
    }
    const title = m.displayName ? `${id} (${m.displayName})` : id;
    collected.push({ id, displayName: title });
  }

  const priorityOrder = [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-4-argon',
    'gemini-4-neon',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
  ];

  collected.sort((a, b) => {
    const score = (id: string) => {
      const idx = priorityOrder.findIndex((p) => id.toLowerCase().includes(p));
      return idx === -1 ? 99 : idx;
    };
    return score(a.id) - score(b.id) || a.id.localeCompare(b.id);
  });

  return collected.length > 0 ? collected : RECOMMENDED_MODELS;
}

async function callGeminiInteractionsBatch(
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

  const ai = new GoogleGenAI({ apiKey: key });
  let activeModel = normalizeGeminiModel(model);
  let includeThinkingLevel = true;
  let triedFallbackModel = false;
  const maxAttempts = 5;
  const retryDelaysSec = [2, 5, 10, 18];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (externalSignal?.aborted) {
      throw new CancelledError();
    }

    const thinkingLevel = includeThinkingLevel ? getThinkingLevelForModel(activeModel) : undefined;

    try {
      const interaction = await ai.interactions.create(
        {
          model: activeModel,
          input: userPrompt,
          system_instruction: SYSTEM_INSTRUCTION,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: BATCH_RESPONSE_SCHEMA,
          },
          generation_config: {
            max_output_tokens: 8192,
            ...(thinkingLevel ? { thinking_level: thinkingLevel } : {}),
          },
        },
        {
          signal: externalSignal,
          timeout_ms: 45000,
        }
      );

      const rawText = interaction.output_text || '';
      if (!rawText.trim()) {
        if (attempt < maxAttempts) {
          includeThinkingLevel = false;
          onRetryNotice?.('Bo‘sh javob keldi, qayta urinilmoqda...');
          await sleep(1500, externalSignal);
          continue;
        }
        throw new Error('Gemini javobi bo‘sh keldi. Qaytadan urinib ko‘ring.');
      }

      const parsed = parseJsonResponseSafe(rawText) as
        | { items?: unknown[] }
        | unknown[];
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray(parsed.items)
          ? parsed.items
          : null;

      if (!list) {
        if (attempt < maxAttempts) {
          onRetryNotice?.('Formatni qayta tekshirilmoqda...');
          await sleep(1500, externalSignal);
          continue;
        }
        throw new Error('Gemini kutilmagan formatda javob qaytardi.');
      }

      return list
        .map((item) => normalizeCardItem((item || {}) as Record<string, unknown>))
        .filter((c) => Boolean(c.kanji));
    } catch (err) {
      if (externalSignal?.aborted || err instanceof CancelledError) {
        throw new CancelledError();
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (externalSignal?.aborted) throw new CancelledError();
      }

      const status = extractHttpStatus(err);

      if (status === 400 && includeThinkingLevel) {
        includeThinkingLevel = false;
        continue;
      }

      if (status === 404 && !triedFallbackModel) {
        triedFallbackModel = true;
        onRetryNotice?.('Faol Gemini modeli avtomatik tanlanmoqda...');
        const fallback =
          activeModel !== DEFAULT_GEMINI_MODEL ? DEFAULT_GEMINI_MODEL : 'gemini-3.5-flash-lite';
        activeModel = fallback;
        onModelResolved?.(fallback);
        continue;
      }

      if ((status === null || RETRYABLE_STATUSES.has(status)) && attempt < maxAttempts) {
        if (status === 503 && activeModel !== 'gemini-3.5-flash-lite') {
          activeModel = 'gemini-3.5-flash-lite';
          onModelResolved?.(activeModel);
        }
        const waitSec = retryDelaysSec[attempt - 1] ?? 10;
        const label =
          status === 429
            ? 'Limit kutish (429)'
            : status
              ? `Server band (${status})`
              : 'Aloqa qayta tiklanmoqda';
        onRetryNotice?.(`${label}: ${waitSec} soniyada davom etadi...`);
        await sleep(waitSec * 1000, externalSignal);
        continue;
      }

      throw new Error(mapGeminiError(err));
    }
  }

  throw new Error('Gemini serveri band. Birozdan so‘ng qayta urinib ko‘ring.');
}

function normalizeWordKey(word: string): string {
  return word.replace(/\s+/g, '').replace(/[（(].*[)）]/g, '').trim();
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
  const prompt = `Quyidagi ${words.length} ta yaponcha so‘z uchun tartibni buzmasdan, har birining o‘qilishi (kana) va o‘zbekcha tarjimasini sinchiklab tekshirib "items" massivida Anki kartalari yarat:\n${numberedList}`;

  const cards = await callGeminiInteractionsBatch(
    prompt,
    apiKey,
    model,
    onRetryNotice,
    externalSignal,
    onModelResolved
  );

  if (cards.length > 0) {
    onCardsReceived?.(cards);
  }

  if (words.length > 1 && cards.length < words.length) {
    const receivedKeys = new Set(cards.map((c) => normalizeWordKey(c.kanji)));
    const missing = words.filter((w) => !receivedKeys.has(normalizeWordKey(w)));
    if (missing.length > 0 && missing.length < words.length) {
      onRetryNotice?.(`${missing.length} ta qolib ketgan so‘z to‘ldirilmoqda...`);
      const retryPrompt = `Quyidagi ${missing.length} ta yaponcha so‘z uchun "items" massivida Anki kartalari yarat:\n${missing
        .map((w, i) => `${i + 1}. ${w}`)
        .join('\n')}`;
      try {
        const extra = await callGeminiInteractionsBatch(
          retryPrompt,
          apiKey,
          model,
          onRetryNotice,
          externalSignal,
          onModelResolved
        );
        if (extra.length > 0) {
          cards.push(...extra);
          onCardsReceived?.(extra);
        }
      } catch {
        // Preserve already succeeded cards
      }
    }
  }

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
 * Re-verifies existing cards (fixes AI reading/meaning hallucinations & upgrades to natural sentence)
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
      await sleep(250, externalSignal);
    }

    const chunk = cardsToFix.slice(i, i + CHUNK_SIZE);
    const itemsPrompt = chunk
      .map(
        (c, idx) =>
          `${idx + 1}. So‘z: "${c.kanji}" | Hozirgi o‘qilish: "${c.reading}" | Hozirgi tarjima: "${c.meaning}"`
      )
      .join('\n');

    const prompt = `Quyidagi mavjud ${chunk.length} ta kartani diqqat bilan audit qil:
1) Agar o‘qilish (kana) xato bo‘lsa, TO‘G‘RI yaponcha kana o‘qilishiga tuzat!
2) Agar o‘zbekcha ma’nosi noaniq yoki xato so‘z aralashgan bo‘lsa, eng aniq o‘zbekcha tarjimaga tuzat!
3) Jukugo o‘rniga shu so‘z ishlatilgan TABIIY yaponcha gap, to‘liq kana o‘qilishi va o‘zbekcha tarjimasini "items" massivida qaytar (aynan ${chunk.length} ta obyekt):
${itemsPrompt}`;

    const results = await callGeminiInteractionsBatch(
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
      const matched = results.find((r) => r.kanji === orig.kanji) || results[idx];
      if (matched) {
        mergedBatch.push({
          ...orig,
          kanji: orig.kanji,
          reading: matched.reading || orig.reading,
          meaning: matched.meaning || orig.meaning,
          mnemonic: matched.mnemonic || orig.mnemonic,
          note: matched.note || orig.note,
          examples: matched.examples,
          compounds: matched.examples.map((ex) => `EX|${JSON.stringify(ex)}`),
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
