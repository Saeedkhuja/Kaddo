import { GeminiModel } from '../types';

export interface GeneratedCardData {
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
  compounds: string[];
}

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

function mapGeminiError(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  if (status === 400 && (lower.includes('api key') || lower.includes('api_key'))) {
    return 'Gemini API kaliti noto‘g‘ri. ⚙️ Sozlamalar dan tekshiring.';
  }
  if (status === 401 || status === 403) {
    return 'Gemini API kalitiga ruxsat berilmadi. Kalitni ⚙️ Sozlamalar da yangilang.';
  }
  if (status === 429) {
    return 'Gemini bepul limiti to‘ldi (daqiqasiga ~10 ta so‘rov). «10 tadan (Tezkor)» rejimida yuboring yoki 1 daqiqa kuting.';
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return `Gemini serveri hozir vaqtincha band (${status}). Bir necha soniyadan so‘ng qayta urinib ko‘ring.`;
  }
  if (status === 404) {
    return 'Tanlangan Gemini modeli topilmadi. ⚙️ Sozlamalar dan modelni gemini-2.5-flash ga o‘zgartiring.';
  }
  return `Gemini API xatoligi (${status}). Internet va API kalitni tekshiring.`;
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function buildGenerationConfig(activeModel: GeminiModel) {
  const thinkingConfig =
    activeModel === 'gemini-3-flash-preview'
      ? { thinkingLevel: 'minimal' }
      : { thinkingBudget: 0 };

  return {
    temperature: 0.4,
    responseMimeType: 'application/json',
    responseSchema: BATCH_RESPONSE_SCHEMA,
    thinkingConfig,
  };
}

export async function generateCardsBatchWithGemini(
  words: string[],
  apiKey: string,
  model: GeminiModel,
  onCardStreamed?: (card: GeneratedCardData) => void,
  onRetryNotice?: (message: string) => void
): Promise<GeneratedCardData[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Avval ⚙️ Sozlamalar bo‘limida Gemini API kalitini kiriting.');
  }
  if (words.length === 0) {
    return [];
  }

  const prompt = `Quyidagi yaponcha so‘z(lar) uchun o‘zbek tilida Anki kartalari yarat: ${words.join(', ')}`;
  let activeModel: GeminiModel = model;
  const maxAttempts = 6;
  const retryDelaysSec = [2, 5, 10, 15, 25];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      activeModel
    )}:generateContent?key=${encodeURIComponent(key)}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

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
          generationConfig: buildGenerationConfig(activeModel),
        }),
      });
      clearTimeout(timeoutId);
    } catch (err) {
      clearTimeout(timeoutId);
      if (attempt < maxAttempts) {
        const waitSec = retryDelaysSec[attempt - 1] ?? 10;
        onRetryNotice?.(
          `Aloqa sekinlashdi, ${waitSec} soniyadan keyin qayta urinilmoqda (${attempt}/${maxAttempts - 1})...`
        );
        await sleep(waitSec * 1000);
        continue;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Gemini javobi 30 soniyada kelmadi. Internetni tekshirib qayta urining.');
      }
      throw new Error('Tarmoq xatoligi: Internet aloqasini tekshiring.');
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (RETRYABLE_STATUSES.has(res.status) && attempt < maxAttempts) {
        if (res.status === 503 && activeModel === 'gemini-3-flash-preview' && attempt >= 2) {
          activeModel = 'gemini-2.5-flash';
        }
        const retryAfterHeader = Number(res.headers.get('Retry-After'));
        const waitSec =
          Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
            ? Math.min(60, Math.ceil(retryAfterHeader))
            : (retryDelaysSec[attempt - 1] ?? 10);

        const reasonLabel =
          res.status === 429 ? 'Limit kutish (429)' : `Server band (${res.status})`;
        onRetryNotice?.(`${reasonLabel}: ${waitSec} soniyadan keyin avtomatik davom etadi...`);
        await sleep(waitSec * 1000);
        continue;
      }
      throw new Error(mapGeminiError(res.status, errText));
    }

    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText || typeof rawText !== 'string') {
      if (attempt < maxAttempts) {
        onRetryNotice?.('Bo‘sh javob keldi, qayta urinilmoqda...');
        await sleep(2000);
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
        await sleep(2000);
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

    for (const card of cards) {
      onCardStreamed?.(card);
    }
    return cards;
  }

  throw new Error('Gemini serveri band. Birozdan so‘ng qayta urinib ko‘ring.');
}

export async function generateSingleCardWithGemini(
  word: string,
  apiKey: string,
  model: GeminiModel
): Promise<GeneratedCardData> {
  const results = await generateCardsBatchWithGemini([word.trim()], apiKey, model);
  if (!results[0]) {
    throw new Error('Karta yaratib bo‘lmadi.');
  }
  return results[0];
}
