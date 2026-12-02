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
    return 'Gemini API limiti vaqtincha to‘ldi (429). Bir ozdan so‘ng qayta urinib ko‘ring.';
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
  const maxAttempts = 4;

  let res: Response | null = null;
  let activeModel: GeminiModel = model;
  let activeController: AbortController | null = null;
  let activeTimeoutId: ReturnType<typeof setTimeout> | null = null;

  const resetInactivityTimeout = (controller: AbortController) => {
    if (activeTimeoutId) clearTimeout(activeTimeoutId);
    activeTimeoutId = setTimeout(() => controller.abort(), 45000);
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      activeModel
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;

    const controller = new AbortController();
    activeController = controller;
    resetInactivityTimeout(controller);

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
    } catch (err) {
      if (activeTimeoutId) clearTimeout(activeTimeoutId);
      activeTimeoutId = null;
      if (attempt < maxAttempts) {
        const waitSec = attempt * 2;
        onRetryNotice?.(
          `Tarmoq uzildi, ${waitSec} soniyadan keyin avtomatik qayta urinilmoqda (${attempt}/${maxAttempts - 1})...`
        );
        await sleep(waitSec * 1000);
        continue;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Gemini javobi juda uzoq cho‘zildi (45s). Internetni tekshirib qayta urining.');
      }
      throw new Error('Tarmoq xatoligi: Internet aloqasini tekshiring.');
    }

    if (res.ok) {
      break;
    }

    if (activeTimeoutId) clearTimeout(activeTimeoutId);
    activeTimeoutId = null;
    const errText = await res.text().catch(() => '');
    if (RETRYABLE_STATUSES.has(res.status) && attempt < maxAttempts) {
      // If preview model is overloaded with 503, try stable gemini-2.5-flash on later attempts
      if (res.status === 503 && activeModel === 'gemini-3-flash-preview' && attempt >= 2) {
        activeModel = 'gemini-2.5-flash';
      }
      const waitSec = attempt === 1 ? 2 : attempt === 2 ? 4 : 7;
      onRetryNotice?.(
        `Gemini serveri band (${res.status}), ${waitSec} soniyadan keyin avtomatik davom etadi...`
      );
      await sleep(waitSec * 1000);
      continue;
    }

    throw new Error(mapGeminiError(res.status, errText));
  }

  if (!res || !res.ok) {
    if (activeTimeoutId) clearTimeout(activeTimeoutId);
    throw new Error('Gemini serveri band. Birozdan so‘ng qayta urinib ko‘ring.');
  }

  const streamedCards: GeneratedCardData[] = [];
  let accumulatedJson = '';
  let scanIndex = 0;

  const processSseLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;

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
  };

  try {
    if (res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (activeController) {
          resetInactivityTimeout(activeController);
        }
        sseBuffer += decoder.decode(value, { stream: true });

        const lines = sseBuffer.split('\n');
        sseBuffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          processSseLine(rawLine);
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

      // Flush final buffered SSE line after stream ends
      sseBuffer += decoder.decode();
      if (sseBuffer.trim()) {
        for (const rawLine of sseBuffer.split('\n')) {
          processSseLine(rawLine);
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
    } else {
      accumulatedJson = await res.text();
    }
  } finally {
    if (activeTimeoutId) clearTimeout(activeTimeoutId);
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
