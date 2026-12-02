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
  if (status === 400 && bodyText.toLowerCase().includes('api key')) {
    return 'Gemini API kaliti noto‘g‘ri. ⚙️ Sozlamalar dan tekshiring.';
  }
  if (status === 401 || status === 403) {
    return 'Gemini API kalitiga ruxsat berilmadi. Kalitni ⚙️ Sozlamalar da yangilang.';
  }
  if (status === 429) {
    return 'Gemini API limiti vaqtincha to‘ldi. Bir necha soniyadan so‘ng qayta urinib ko‘ring.';
  }
  if (status === 404) {
    return 'Tanlangan Gemini modeli topilmadi. ⚙️ Sozlamalar dan modelni o‘zgartirib ko‘ring.';
  }
  return `Gemini API xatoligi (${status}). Internet va API kalitni tekshiring.`;
}

export async function generateCardsBatchWithGemini(
  words: string[],
  apiKey: string,
  model: GeminiModel
): Promise<GeneratedCardData[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Avval ⚙️ Sozlamalar bo‘limida Gemini API kalitini kiriting.');
  }
  if (words.length === 0) {
    return [];
  }

  const prompt = `Quyidagi yaponcha so‘z(lar) uchun o‘zbek tilida Anki kartalari yarat: ${words.join(', ')}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(key)}`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          responseSchema: BATCH_RESPONSE_SCHEMA,
        },
      }),
    });
  } catch {
    throw new Error('Tarmoq xatoligi: Internet aloqasini tekshiring.');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(mapGeminiError(res.status, errText));
  }

  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Gemini javobi bo‘sh keldi. Qaytadan urinib ko‘ring.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini JSON formatini o‘qib bo‘lmadi. Qayta urinib ko‘ring.');
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Gemini kutilmagan formatda javob qaytardi.');
  }

  return parsed.map((item) => ({
    kanji: String(item.kanji || '').trim(),
    reading: String(item.reading || '').trim(),
    meaning: String(item.meaning || '').trim(),
    mnemonic: String(item.mnemonic || '').trim(),
    note: String(item.note || '').trim(),
    compounds: Array.isArray(item.compounds)
      ? item.compounds.map((c: unknown) => String(c).trim()).filter(Boolean).slice(0, 4)
      : [],
  }));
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
