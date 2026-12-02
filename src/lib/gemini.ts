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
    return 'Gemini API limiti vaqtincha to‘ldi. 10-15 soniyadan so‘ng qayta urinib ko‘ring.';
  }
  if (status === 404) {
    return 'Tanlangan Gemini modeli topilmadi. ⚙️ Sozlamalar dan modelni gemini-2.5-flash ga o‘zgartiring.';
  }
  return `Gemini API xatoligi (${status}). Internet va API kalitni tekshiring.`;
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

/**
 * Extracts completed top-level JSON objects from a partially streamed JSON array string.
 */
function extractCompletedObjects(
  buffer: string,
  scanFromIndex: number
): { objects: GeneratedCardData[]; nextScanIndex: number } {
  const objects: GeneratedCardData[] = [];
  let inString = false;
  let escape = false;
  let depth = 0;
  let objStart = -1;
  let lastConsumedEnd = scanFromIndex;

  for (let i = scanFromIndex; i < buffer.length; i++) {
    const ch = buffer[i];

    if (escape) {
      escape = false;
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) {
        objStart = i;
      }
      depth++;
    } else if (ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && objStart !== -1) {
          const slice = buffer.slice(objStart, i + 1);
          try {
            const parsed = JSON.parse(slice) as Record<string, unknown>;
            const normalized = normalizeCardItem(parsed);
            if (normalized.kanji) {
              objects.push(normalized);
            }
          } catch {
            // ignore malformed partial slice; full parse at end will recover if needed
          }
          objStart = -1;
          lastConsumedEnd = i + 1;
        }
      }
    }
  }

  return { objects, nextScanIndex: lastConsumedEnd };
}

export async function generateCardsBatchWithGemini(
  words: string[],
  apiKey: string,
  model: GeminiModel,
  onCardStreamed?: (card: GeneratedCardData) => void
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
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45000);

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
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          responseSchema: BATCH_RESPONSE_SCHEMA,
        },
      }),
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Gemini javobi juda uzoq cho‘zildi (45s). Internetni tekshirib qayta urining.');
    }
    throw new Error('Tarmoq xatoligi: Internet aloqasini tekshiring.');
  }

  if (!res.ok) {
    clearTimeout(timeoutId);
    const errText = await res.text().catch(() => '');
    throw new Error(mapGeminiError(res.status, errText));
  }

  const streamedCards: GeneratedCardData[] = [];
  let accumulatedJson = '';
  let scanIndex = 0;

  if (res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        const lines = sseBuffer.split('\n');
        sseBuffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          try {
            const eventJson = JSON.parse(payload);
            const parts = eventJson?.candidates?.[0]?.content?.parts;
            if (Array.isArray(parts)) {
              for (const part of parts) {
                if (typeof part?.text === 'string') {
                  accumulatedJson += part.text;
                }
              }
            }
          } catch {
            // ignore incomplete SSE line
          }
        }

        const { objects, nextScanIndex } = extractCompletedObjects(accumulatedJson, scanIndex);
        if (objects.length > 0) {
          scanIndex = nextScanIndex;
          for (const card of objects) {
            streamedCards.push(card);
            onCardStreamed?.(card);
          }
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }
  } else {
    clearTimeout(timeoutId);
    accumulatedJson = await res.text();
  }

  if (streamedCards.length > 0) {
    return streamedCards;
  }

  // Fallback full JSON parse if incremental extraction caught nothing
  if (!accumulatedJson.trim()) {
    throw new Error('Gemini javobi bo‘sh keldi. API kalit va modelni tekshiring.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(accumulatedJson);
  } catch {
    throw new Error('Gemini JSON formatini o‘qib bo‘lmadi. Qayta urinib ko‘ring.');
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Gemini kutilmagan formatda javob qaytardi.');
  }

  const fallbackCards = parsed.map((item) =>
    normalizeCardItem(item as Record<string, unknown>)
  );
  for (const card of fallbackCards) {
    onCardStreamed?.(card);
  }
  return fallbackCards;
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
