import { GoogleGenAI } from '@google/genai';
import type { KanjiPart, VocabularyItem, VocabularyStatus } from '../types.ts';
import {
  classifyGeminiError,
  GeminiClassifiedError,
} from './geminiErrors.ts';

export const DEFAULT_RETRY_DELAYS_MS = [20_000, 60_000] as const;
export const DEFAULT_SERVER_MODEL_FALLBACK = 'gemini-4-hydrogen';

export type ServerAiProvider = 'gemini' | 'omniroute' | 'openrouter' | 'openai-compatible';

export interface ServerGeminiConfig {
  provider: ServerAiProvider;
  baseUrl?: string;
  apiKey: string;
  model: string;
}

export function resolveServerAiConfig(
  getEnv: (name: string) => string | undefined
): ServerGeminiConfig {
  const rawProvider = (getEnv('AI_PROVIDER') || '').trim().toLowerCase();
  const baseUrlRaw = (getEnv('AI_BASE_URL') || '').trim();
  const aiApiKey = (getEnv('AI_API_KEY') || '').trim();
  const geminiApiKey = (getEnv('GEMINI_API_KEY') || '').trim();
  const aiModel = (getEnv('AI_MODEL') || '').trim();
  const geminiModel = (getEnv('GEMINI_MODEL') || '').trim();

  const useOpenAiCompatible =
    rawProvider !== 'gemini' &&
    Boolean(
      baseUrlRaw ||
        rawProvider === 'omniroute' ||
        rawProvider === 'openrouter' ||
        rawProvider === 'openai' ||
        rawProvider === 'openai-compatible'
    );

  if (useOpenAiCompatible) {
    let provider: ServerAiProvider = 'openai-compatible';
    if (rawProvider === 'openrouter' || baseUrlRaw.toLowerCase().includes('openrouter.ai')) {
      provider = 'openrouter';
    } else if (rawProvider === 'omniroute' || baseUrlRaw.includes('20128')) {
      provider = 'omniroute';
    }

    const baseUrl =
      baseUrlRaw ||
      (provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'http://127.0.0.1:20128/v1');
    const apiKey = aiApiKey || geminiApiKey;
    const model =
      aiModel || geminiModel || (provider === 'omniroute' ? 'auto' : DEFAULT_SERVER_MODEL_FALLBACK);

    if (!apiKey) {
      throw new GeminiClassifiedError(
        classifyGeminiError(new Error('missing_server_config'), model)
      );
    }

    return { provider, baseUrl, apiKey, model };
  }

  const model = geminiModel || aiModel || DEFAULT_SERVER_MODEL_FALLBACK;
  if (!geminiApiKey) {
    throw new GeminiClassifiedError(classifyGeminiError(new Error('missing_server_config'), model));
  }
  return { provider: 'gemini', apiKey: geminiApiKey, model };
}

export const resolveServerGeminiConfig = resolveServerAiConfig;

export function buildOpenAiChatCompletionsUrl(baseUrl: string): string {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://127.0.0.1:20128/v1/chat/completions';
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  if (trimmed.endsWith('/v1')) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

export const VOCABULARY_SYSTEM_INSTRUCTION = `Sen professional yapon tili lug‘atshunosi va o‘qituvchisisiz.
Vazifa: Faqat berilgan yaponcha so‘zlar ro‘yxati uchun o‘zbek tilida aniq vocabulary metadata yarat.

QAT’IY QOIDALAR:
1. Javob FAQAT yaroqli JSON bo‘lsin. Markdown (\`\`\`json), izoh yoki qo‘shimcha matn YOZMA.
2. Har bir so‘z uchun barcha maydonlarni to‘ldir:
   - "word": berilgan so‘z aynan o‘zi;
   - "kana": hiragana/katakana o‘qilishi (romaji aralashtirma);
   - "romaji": aniq romaji talaffuzi;
   - "meaningUz": o‘zbekcha asosiy va tabiiy ma’no;
   - "kanjiParts": so‘z tarkibidagi har bir kanji va uning o‘zbekcha ma’nosi ([{ "kanji": "...", "meaningUz": "..." }]);
   - "associationUz": eslab qolish uchun qisqa, mantiqiy o‘zbekcha assotsiatsiya;
   - "exampleJapanese": kundalik hayotda ishlatiladigan tabiiy yaponcha misol gap (shu so‘z albatta qatnashsin);
   - "exampleKana": misol gapning to‘liq kana shakli;
   - "exampleUz": misol gapning ravon o‘zbekcha tarjimasi;
   - "status": "ready" yoki "needs_review";
   - "confidence": 0.0 dan 1.0 gacha ishonchlilik darajasi;
   - "note": izoh yoki noaniqlik sababi.
3. Agar so‘zning o‘qilishi yoki ma’nosi kontekstsiz noaniq bo‘lsa (masalan bir nechta keng tarqalgan o‘qilishlar bo‘lsa):
   - taxmin qilib ishonchli ko‘rinishda to‘ldirma;
   - "status": "needs_review" qil;
   - "confidence" qiymatini 0.65 dan past qil;
   - "note" maydonida noaniqlik sababini aniq yoz.`;

export const VOCABULARY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          word: { type: 'string' },
          kana: { type: 'string' },
          romaji: { type: 'string' },
          meaningUz: { type: 'string' },
          kanjiParts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kanji: { type: 'string' },
                meaningUz: { type: 'string' },
              },
              required: ['kanji', 'meaningUz'],
            },
          },
          associationUz: { type: 'string' },
          exampleJapanese: { type: 'string' },
          exampleKana: { type: 'string' },
          exampleUz: { type: 'string' },
          status: { type: 'string', enum: ['ready', 'needs_review'] },
          confidence: { type: 'number' },
          note: { type: 'string' },
        },
        required: [
          'word',
          'kana',
          'romaji',
          'meaningUz',
          'kanjiParts',
          'associationUz',
          'exampleJapanese',
          'exampleKana',
          'exampleUz',
          'status',
          'confidence',
        ],
      },
    },
  },
  required: ['items'],
};

export interface RawGeminiVocabularyItem {
  word?: unknown;
  kana?: unknown;
  romaji?: unknown;
  meaningUz?: unknown;
  kanjiParts?: unknown;
  associationUz?: unknown;
  exampleJapanese?: unknown;
  exampleKana?: unknown;
  exampleUz?: unknown;
  status?: unknown;
  confidence?: unknown;
  note?: unknown;
}

export interface BatchCallResult {
  items: VocabularyItem[];
  failedWords: Array<{ word: string; reason: string }>;
  attempts: number;
  model: string;
}

export type GeminiModelInvoker = (params: {
  apiKey: string;
  model: string;
  provider?: ServerAiProvider;
  baseUrl?: string;
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  signal?: AbortSignal;
}) => Promise<string>;

function deterministicVocabId(importId: string, lesson: string, word: string): string {
  const seed = `${importId}::${lesson}::${word}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (ch + (i << 3)), 0x27d4eb2f) >>> 0;
  }
  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');
  const p3 = '4' + hex.slice(13, 16);
  const v4 = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  const p4 = v4 + hex.slice(17, 20);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${p3}-${p4}-${hex.slice(20, 32)}`;
}

function getThinkingLevelForModel(modelId: string): 'minimal' | 'low' | undefined {
  const m = modelId.toLowerCase();
  if (m.includes('3.5-flash-lite') || m.includes('3.1-flash-lite') || m.includes('3.6-flash')) {
    return 'minimal';
  }
  if (m.includes('gemini-4-') || m.includes('3.8-flash') || m.includes('3.7-flash')) {
    return 'low';
  }
  return undefined;
}

export const defaultSdkModelInvoker: GeminiModelInvoker = async ({
  apiKey,
  model,
  systemInstruction,
  prompt,
  schema,
  signal,
}) => {
  const ai = new GoogleGenAI({ apiKey });
  const thinkingLevel = getThinkingLevelForModel(model);

  const interaction = await ai.interactions.create(
    {
      model,
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: {
        max_output_tokens: 8192,
        ...(thinkingLevel ? { thinking_level: thinkingLevel } : {}),
      },
    },
    {
      signal,
      timeout_ms: 45_000,
      retries: {
        strategy: 'none',
      },
    }
  );

  return interaction.output_text || '';
};

const OPENAI_JSON_STRUCTURE_HINT = `
JSON FORMATI (QAT'IY SHABLON):
{
  "items": [
    {
      "word": "...",
      "kana": "...",
      "romaji": "...",
      "meaningUz": "...",
      "kanjiParts": [{ "kanji": "...", "meaningUz": "..." }],
      "associationUz": "...",
      "exampleJapanese": "...",
      "exampleKana": "...",
      "exampleUz": "...",
      "status": "ready",
      "confidence": 0.95,
      "note": ""
    }
  ]
}`;

function extractOpenAiContent(json: Record<string, unknown>): string {
  const choices = Array.isArray(json.choices) ? json.choices : [];
  const first = choices[0] as
    | {
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
        };
      }
    | undefined;
  const content = first?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text as string)
      .join('');
  }
  return '';
}

export const defaultOpenAiCompatibleInvoker: GeminiModelInvoker = async ({
  apiKey,
  model,
  baseUrl,
  systemInstruction,
  prompt,
  signal,
}) => {
  const endpoint = buildOpenAiChatCompletionsUrl(baseUrl || 'http://127.0.0.1:20128/v1');
  const systemText = `${systemInstruction}\n${OPENAI_JSON_STRUCTURE_HINT}`;

  const sendRequest = async (useResponseFormat: boolean): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    const onParentAbort = () => controller.abort();
    if (signal?.aborted) {
      clearTimeout(timer);
      throw new Error('cancelled');
    }
    signal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const payload: Record<string, unknown> = {
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemText },
          { role: 'user', content: prompt },
        ],
      };
      if (useResponseFormat) {
        payload.response_format = { type: 'json_object' };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (
          useResponseFormat &&
          res.status === 400 &&
          errText.toLowerCase().includes('response_format')
        ) {
          return await sendRequest(false);
        }
        let parsedMsg = errText;
        try {
          const parsedErr = JSON.parse(errText) as { error?: { message?: string }; message?: string };
          parsedMsg = parsedErr.error?.message || parsedErr.message || errText;
        } catch {
          // use raw text
        }
        throw Object.assign(new Error(parsedMsg || `HTTP ${res.status}`), { status: res.status });
      }

      const json = (await res.json()) as Record<string, unknown>;
      return extractOpenAiContent(json);
    } catch (err) {
      if (signal?.aborted) {
        throw new Error('cancelled');
      }
      throw err;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onParentAbort);
    }
  };

  return await sendRequest(true);
};

export function parseStrictVocabularyJson(rawText: string): RawGeminiVocabularyItem[] {
  const trimmed = (rawText || '').trim();
  if (!trimmed || trimmed.startsWith('```')) {
    throw new GeminiClassifiedError(
      classifyGeminiError(new Error('invalid_json: markdown or empty'))
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new GeminiClassifiedError(classifyGeminiError(new Error('invalid_json')));
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !Array.isArray((parsed as { items?: unknown }).items)
  ) {
    throw new GeminiClassifiedError(
      classifyGeminiError(new Error('invalid_json: missing items array'))
    );
  }

  return (parsed as { items: RawGeminiVocabularyItem[] }).items;
}

export function normalizeVocabularyItem(
  raw: RawGeminiVocabularyItem,
  context: { importId: string; lesson: string; expectedWord?: string; nowIso?: string }
): VocabularyItem | null {
  const word = String(raw.word || context.expectedWord || '').trim();
  if (!word) return null;

  const kana = String(raw.kana || '').trim();
  const romaji = String(raw.romaji || '').trim();
  const meaningUz = String(raw.meaningUz || '').trim();
  const associationUz = String(raw.associationUz || '').trim();
  const exampleJapanese = String(raw.exampleJapanese || '').trim();
  const exampleKana = String(raw.exampleKana || '').trim();
  const exampleUz = String(raw.exampleUz || '').trim();
  const rawNote = String(raw.note || '').trim();

  const rawConf = Number(raw.confidence);
  const confidence = Number.isFinite(rawConf)
    ? Math.max(0, Math.min(1, Number(rawConf.toFixed(2))))
    : 0.5;

  const kanjiParts: KanjiPart[] = Array.isArray(raw.kanjiParts)
    ? raw.kanjiParts
        .map((p) => {
          const obj = (p || {}) as { kanji?: unknown; meaningUz?: unknown };
          return {
            kanji: String(obj.kanji || '').trim(),
            meaningUz: String(obj.meaningUz || '').trim(),
          };
        })
        .filter((p) => p.kanji.length > 0)
    : [];

  const isAmbiguous =
    raw.status === 'needs_review' ||
    confidence < 0.7 ||
    !kana ||
    !meaningUz;

  const status: VocabularyStatus = isAmbiguous ? 'needs_review' : 'ready';
  const note = isAmbiguous
    ? rawNote || 'O‘qilish yoki ma’no kontekstsiz noaniq (tekshirish kerak).'
    : rawNote;

  const nowIso = context.nowIso || new Date().toISOString();

  return {
    id: deterministicVocabId(context.importId, context.lesson, word),
    importId: context.importId,
    lesson: context.lesson,
    word,
    kana,
    romaji,
    meaningUz,
    kanjiParts,
    associationUz,
    exampleJapanese,
    exampleKana,
    exampleUz,
    note,
    confidence: isAmbiguous ? Math.min(confidence, 0.65) : confidence,
    status,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function buildBatchPrompt(words: string[], lesson: string): string {
  const numbered = words.map((w, idx) => `${idx + 1}. ${w}`).join('\n');
  return `Dars (Lesson): ${lesson}
Quyidagi faqat ${words.length} ta yaponcha so‘z uchun "items" massivida valid JSON qaytar (tartibni saqla):
${numbered}`;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new GeminiClassifiedError(classifyGeminiError(new Error('cancelled'))));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new GeminiClassifiedError(classifyGeminiError(new Error('cancelled'))));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface ExecuteBatchOptions {
  importId: string;
  lesson: string;
  words: string[];
  config: ServerGeminiConfig;
  invoker?: GeminiModelInvoker;
  retryDelaysMs?: readonly number[];
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
}

/**
 * Processes a single batch of <=10 words with strict JSON parsing and max 2 retries (20s, 60s).
 * Never runs parallel retries or falls back silently to another model.
 */
export async function executeVocabularyBatch({
  importId,
  lesson,
  words,
  config,
  invoker,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  sleepFn = sleepWithAbort,
  signal,
}: ExecuteBatchOptions): Promise<BatchCallResult> {
  if (words.length === 0) {
    return { items: [], failedWords: [], attempts: 0, model: config.model };
  }

  const effectiveInvoker =
    invoker ||
    (config.provider && config.provider !== 'gemini'
      ? defaultOpenAiCompatibleInvoker
      : defaultSdkModelInvoker);
  const maxRetries = Math.min(2, retryDelaysMs.length);
  const prompt = buildBatchPrompt(words, lesson);
  let attempts = 0;

  while (true) {
    if (signal?.aborted) {
      throw new GeminiClassifiedError(classifyGeminiError(new Error('cancelled'), config.model));
    }

    attempts += 1;

    try {
      const rawText = await effectiveInvoker({
        apiKey: config.apiKey,
        model: config.model,
        provider: config.provider,
        baseUrl: config.baseUrl,
        systemInstruction: VOCABULARY_SYSTEM_INSTRUCTION,
        prompt,
        schema: VOCABULARY_RESPONSE_SCHEMA,
        signal,
      });

      const rawItems = parseStrictVocabularyJson(rawText);
      const nowIso = new Date().toISOString();
      const byWord = new Map<string, VocabularyItem>();
      const failedWords: Array<{ word: string; reason: string }> = [];

      for (let i = 0; i < rawItems.length; i++) {
        const raw = rawItems[i];
        const expected = words[i];
        const norm = normalizeVocabularyItem(raw, {
          importId,
          lesson,
          expectedWord: typeof raw?.word === 'string' && raw.word.trim() ? raw.word : expected,
          nowIso,
        });
        if (norm) {
          byWord.set(norm.word, norm);
        }
      }

      const items: VocabularyItem[] = [];
      for (const w of words) {
        const matched = byWord.get(w);
        if (matched) {
          items.push(matched);
        } else {
          failedWords.push({
            word: w,
            reason: 'Gemini ushbu so‘z uchun yaroqli ma’lumot qaytarmadi.',
          });
        }
      }

      return { items, failedWords, attempts, model: config.model };
    } catch (err) {
      const classified = classifyGeminiError(err, config.model);
      if (classified.code === 'cancelled') {
        throw new GeminiClassifiedError(classified);
      }

      const retryIndex = attempts - 1;
      if (classified.retryable && retryIndex < maxRetries) {
        const waitMs = retryDelaysMs[retryIndex];
        await sleepFn(waitMs, signal);
        continue;
      }

      throw new GeminiClassifiedError(classified);
    }
  }
}
