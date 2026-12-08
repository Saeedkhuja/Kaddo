// Supabase Edge Function: generate-vocabulary
// Reads GEMINI_API_KEY and GEMINI_MODEL strictly from Supabase Edge Function Secrets / Env.
// Never returns or logs API keys to the client.

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_FALLBACK_MODEL = 'gemini-4-hydrogen';
const RETRY_DELAYS_MS = [20_000, 60_000];

const VOCABULARY_SYSTEM_INSTRUCTION = `Sen professional yapon tili lug‘atshunosi va o‘qituvchisisiz.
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
3. Agar so‘zning o‘qilishi yoki ma’nosi kontekstsiz noaniq bo‘lsa:
   - taxmin qilib to‘ldirma;
   - "status": "needs_review" qil;
   - "confidence" qiymatini 0.65 dan past qil;
   - "note" maydonida noaniqlik sababini aniq yoz.`;

const VOCABULARY_RESPONSE_SCHEMA = {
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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function deterministicUuid(seed: string): string {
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

function sanitizeDetail(raw: string, maxLen = 240): string {
  const cleaned = String(raw || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/\bsk-(?:or-v1-)?[0-9A-Za-z_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned;
}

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

function buildOpenAiChatCompletionsUrl(baseUrl: string): string {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://127.0.0.1:20128/v1/chat/completions';
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  if (trimmed.endsWith('/v1')) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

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

function resolveEdgeAiConfig() {
  const rawProvider = (Deno.env.get('AI_PROVIDER') || '').trim().toLowerCase();
  const baseUrlRaw = (Deno.env.get('AI_BASE_URL') || '').trim();
  const aiApiKey = (Deno.env.get('AI_API_KEY') || '').trim();
  const geminiApiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
  const aiModel = (Deno.env.get('AI_MODEL') || '').trim();
  const geminiModel = (Deno.env.get('GEMINI_MODEL') || '').trim();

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
    let provider = 'openai-compatible';
    if (rawProvider === 'openrouter' || baseUrlRaw.toLowerCase().includes('openrouter.ai')) {
      provider = 'openrouter';
    } else if (rawProvider === 'omniroute' || baseUrlRaw.includes('20128')) {
      provider = 'omniroute';
    }
    const baseUrl =
      baseUrlRaw ||
      (provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'http://127.0.0.1:20128/v1');
    const apiKey = aiApiKey || geminiApiKey;
    const model = aiModel || geminiModel || (provider === 'omniroute' ? 'auto' : DEFAULT_FALLBACK_MODEL);
    return { provider, baseUrl, apiKey, model };
  }

  return {
    provider: 'gemini',
    baseUrl: '',
    apiKey: geminiApiKey,
    model: geminiModel || aiModel || DEFAULT_FALLBACK_MODEL,
  };
}

function classifyError(status: number | null, rawText: string, modelName: string) {
  const lower = rawText.toLowerCase();
  const safeDetail = sanitizeDetail(rawText);
  const detailSuffix = safeDetail ? ` (${status ? `HTTP ${status}: ` : ''}${safeDetail})` : '';

  if (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    (status === 400 && (lower.includes('api key') || lower.includes('api_key'))) ||
    status === 401
  ) {
    return {
      code: 'invalid_api_key',
      message: 'API key noto‘g‘ri. Supabase Secret (GEMINI_API_KEY) ni tekshiring.',
      retryable: false,
      rateLimited: false,
    };
  }
  if (
    lower.includes('free_tier_verification_required') ||
    lower.includes('must be verified') ||
    lower.includes('aistudio.google.com/verify') ||
    lower.includes('account verification required') ||
    lower.includes('verify your account')
  ) {
    return {
      code: 'free_tier_verification_required',
      message: `Google AI Studio loyihasini telefon (QR-kod) orqali tasdiqlash kerak (karta/billing shart emas): https://aistudio.google.com/projects${detailSuffix}`,
      retryable: false,
      rateLimited: false,
    };
  }
  if (
    status === 404 ||
    lower.includes('model not found') ||
    lower.includes('is not found for api version') ||
    lower.includes('not supported for') ||
    (status === 403 && lower.includes('model'))
  ) {
    return {
      code: 'model_not_found',
      message: `Model topilmadi (${modelName}): ushbu Google AI Studio loyihasida mavjud emas.${detailSuffix}`,
      retryable: false,
      rateLimited: false,
    };
  }
  const hasZeroQuotaLimit =
    lower.includes('limit: 0') ||
    lower.includes('"quota_limit_value":"0"') ||
    lower.includes('"quota_limit_value": "0"') ||
    (lower.includes('free_tier_requests') && lower.includes('limit: 0'));
  if (hasZeroQuotaLimit && (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota'))) {
    return {
      code: 'billing_required',
      message: `Billing yoki boshqa model kerak: "${modelName}" uchun Free Tier kvotasi 0 (limit: 0).${detailSuffix}`,
      retryable: false,
      rateLimited: false,
    };
  }
  if (
    lower.includes('per_day') ||
    lower.includes('per day') ||
    lower.includes('requestsperday') ||
    lower.includes('daily quota') ||
    lower.includes('rpd')
  ) {
    return {
      code: 'daily_quota_exhausted',
      message: 'Daily quota tugadi: bugungi kunlik Gemini API kvotasi to‘ldi.',
      retryable: false,
      rateLimited: true,
    };
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('rate limit') || lower.includes('quota exceeded')) {
    return {
      code: 'rate_limit',
      message: 'API limiti yetdi, keyinroq davom ettirish mumkin',
      retryable: true,
      rateLimited: true,
    };
  }
  if (
    status === 402 ||
    lower.includes('billing account') ||
    lower.includes('billing is not enabled') ||
    lower.includes('enable billing') ||
    lower.includes('set up billing') ||
    lower.includes('prepay') ||
    lower.includes('payment') ||
    (lower.includes('billing') && !lower.includes('billing details'))
  ) {
    return {
      code: 'billing_required',
      message: `Billing kerak: ushbu Google AI Studio loyihasi uchun to‘lov hisobi (billing) talab qilinadi.${detailSuffix}`,
      retryable: false,
      rateLimited: false,
    };
  }
  if (lower.includes('invalid_json')) {
    return {
      code: 'invalid_json',
      message: 'JSON noto‘g‘ri: Gemini javobi yaroqli JSON formatida kelmadi.',
      retryable: false,
      rateLimited: false,
    };
  }
  if (status === 408 || status === 504 || lower.includes('timeout') || lower.includes('abort')) {
    return {
      code: 'timeout',
      message: 'Timeout: Gemini API javobi belgilangan vaqt ichida kelmadi.',
      retryable: true,
      rateLimited: false,
    };
  }
  if (status === 500 || status === 502 || status === 503 || lower.includes('network') || lower.includes('fetch')) {
    return {
      code: 'network_error',
      message: `Vaqtinchalik Gemini tarmoq xatosi${status ? ` (${status})` : ''}.`,
      retryable: true,
      rateLimited: false,
    };
  }
  return {
    code: 'unknown',
    message: safeDetail || 'Kutilmagan server xatoligi.',
    retryable: false,
    rateLimited: false,
  };
}

function getThinkingLevel(modelId: string): string | undefined {
  const m = modelId.toLowerCase();
  if (m.includes('3.5-flash-lite') || m.includes('3.1-flash-lite') || m.includes('3.6-flash')) {
    return 'minimal';
  }
  if (m.includes('gemini-4-') || m.includes('3.8-flash') || m.includes('3.7-flash')) {
    return 'low';
  }
  return undefined;
}

function extractOutputTextFromInteraction(json: Record<string, unknown>): string {
  if (typeof json.output_text === 'string') return json.output_text;
  const containers = Array.isArray(json.outputs)
    ? json.outputs
    : Array.isArray(json.steps)
      ? json.steps
      : [];
  for (let i = containers.length - 1; i >= 0; i--) {
    const step = containers[i] as {
      type?: string;
      text?: string;
      content?: Array<{ type?: string; text?: string }>;
    };
    if (step?.type === 'text' && typeof step.text === 'string') {
      return step.text;
    }
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const texts = step.content
        .filter((c) => c?.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text as string);
      if (texts.length > 0) return texts.join('');
    }
  }
  return '';
}

async function isAuthorizedRequest(req: Request): Promise<boolean> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
  const pubKeysRaw = (Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '').trim();
  const knownKeys = new Set<string>();
  if (anonKey) knownKeys.add(anonKey);
  if (pubKeysRaw) {
    try {
      const parsed = JSON.parse(pubKeysRaw) as Record<string, string>;
      Object.values(parsed).forEach((v) => {
        if (typeof v === 'string' && v.trim()) knownKeys.add(v.trim());
      });
    } catch {
      // ignore malformed env json
    }
  }

  const reqApiKey = (req.headers.get('apikey') || '').trim();
  if (reqApiKey && knownKeys.has(reqApiKey)) {
    return true;
  }

  const authHeader = (req.headers.get('authorization') || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ') && supabaseUrl && (anonKey || reqApiKey)) {
    const sb = createClient(supabaseUrl, anonKey || reqApiKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data } = await sb.auth.getUser();
    if (data.user?.id) return true;
  }

  return false;
}

function buildClozeSentence(exampleJapanese: string, word: string): string {
  const sentence = (exampleJapanese || '').trim();
  const target = (word || '').trim();
  if (!sentence) return '＿＿＿＿';
  if (!target) return sentence;
  if (sentence.includes(target)) return sentence.split(target).join('＿＿＿＿');
  const stem = target.match(/^([\u4e00-\u9faf]{1,6})/)?.[1];
  if (stem && sentence.includes(stem)) return sentence.split(stem).join('＿＿＿＿');
  return `${sentence}（＿＿＿＿）`;
}

function generateStudyCardsLocal(vocab: Record<string, unknown>, nowIso: string) {
  if (vocab.status !== 'ready') return [];
  const word = String(vocab.word || '');
  const kana = String(vocab.kana || '');
  const romaji = String(vocab.romaji || '');
  const meaningUz = String(vocab.meaningUz || '');
  const lesson = String(vocab.lesson || 'Umumiy');
  const kanjiParts = Array.isArray(vocab.kanjiParts) ? vocab.kanjiParts : [];
  const associationUz = String(vocab.associationUz || '');
  const exampleJapanese = String(vocab.exampleJapanese || '');
  const exampleKana = String(vocab.exampleKana || '');
  const exampleUz = String(vocab.exampleUz || '');
  const vocabularyId = String(vocab.id);

  const specs = [
    {
      cardType: 'kanji_to_kana_meaning',
      frontJson: { promptLabel: 'Kanji → かな + Ma’no', word, lesson },
      backJson: { kana, romaji, meaningUz },
    },
    {
      cardType: 'kanji_to_parts_assoc',
      frontJson: { promptLabel: 'Kanji → Qismlar + Assotsiatsiya', word, lesson },
      backJson: { kanjiParts, associationUz, meaningUz },
    },
    {
      cardType: 'kana_to_kanji_meaning',
      frontJson: { promptLabel: 'かな → Kanji + Ma’no', kana, romaji, lesson },
      backJson: { word, meaningUz },
    },
    {
      cardType: 'kana_meaning_to_kanji',
      frontJson: { promptLabel: 'かな + Ma’no → Kanji', kana, romaji, meaningUz, lesson },
      backJson: { word },
    },
    {
      cardType: 'kana_meaning_to_writing',
      frontJson: {
        promptLabel: 'かな + Ma’no → Kanji yozish',
        kana,
        romaji,
        meaningUz,
        lesson,
        requiresSketchPad: true,
      },
      backJson: { word, kanjiParts },
    },
    {
      cardType: 'example_cloze',
      frontJson: {
        promptLabel: 'Misol gap → Tushib qolgan so‘z',
        clozeJapanese: buildClozeSentence(exampleJapanese, word),
        exampleUz,
        lesson,
      },
      backJson: { missingWord: word, kana, exampleJapanese, exampleKana, meaningUz },
    },
  ];

  return specs.map((s) => ({
    id: deterministicUuid(`${vocabularyId}::${s.cardType}`),
    vocabularyId,
    cardType: s.cardType,
    frontJson: s.frontJson,
    backJson: s.backJson,
    attempts: 0,
    correctCount: 0,
    wrongCount: 0,
    nextReviewAt: nowIso,
    lastReviewedAt: null,
    createdAt: nowIso,
  }));
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, errorCode: 'unknown', message: 'Method not allowed' }, 405);
  }

  const authorized = await isAuthorizedRequest(req);
  if (!authorized) {
    return jsonResponse(
      { ok: false, errorCode: 'unknown', message: 'Unauthorized request' },
      401
    );
  }

  const { provider, baseUrl, apiKey, model } = resolveEdgeAiConfig();

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({
      ok: false,
      errorCode: 'invalid_json',
      message: 'So‘rov JSON formati noto‘g‘ri.',
      rateLimited: false,
    }, 400);
  }

  const action = String(body.action || 'generate_batch');

  if (action === 'health') {
    if (!apiKey) {
      return jsonResponse({
        ok: false,
        configured: false,
        model,
        errorCode: 'missing_server_config',
        message: 'Supabase Edge Function Secret da GEMINI_API_KEY sozlanmagan.',
      });
    }
    return jsonResponse({ ok: true, configured: true, provider, model });
  }

  if (!apiKey) {
    return jsonResponse({
      ok: false,
      errorCode: 'missing_server_config',
      message: 'Serverda GEMINI_API_KEY sozlanmagan (Supabase Edge Function Secret ga qo‘shing).',
      rateLimited: false,
    });
  }

  const words = Array.isArray(body.words)
    ? body.words.map((w) => String(w || '').trim()).filter(Boolean)
    : [];
  if (words.length === 0 || words.length > 10) {
    return jsonResponse({
      ok: false,
      errorCode: 'unknown',
      message: 'Har bir batchda 1 dan 10 tagacha so‘z bo‘lishi kerak.',
      rateLimited: false,
    }, 400);
  }

  const importId = String(body.importId || deterministicUuid(`import:${Date.now()}`));
  const lesson = String(body.lesson || 'Umumiy').trim() || 'Umumiy';

  const numbered = words.map((w, i) => `${i + 1}. ${w}`).join('\n');
  const prompt = `Dars (Lesson): ${lesson}\nQuyidagi faqat ${words.length} ta yaponcha so‘z uchun "items" massivida valid JSON qaytar (tartibni saqla):\n${numbered}`;

  const thinkingLevel = getThinkingLevel(model);
  let attempts = 0;
  let lastErrorInfo: ReturnType<typeof classifyError> | null = null;

  while (attempts <= RETRY_DELAYS_MS.length) {
    attempts += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);

    try {
      const isOpenAiCompatible = provider !== 'gemini';
      let res: Response;
      if (isOpenAiCompatible) {
        const endpoint = buildOpenAiChatCompletionsUrl(baseUrl);
        const makeBody = (withFormat: boolean) =>
          JSON.stringify({
            model,
            temperature: 0.2,
            ...(withFormat ? { response_format: { type: 'json_object' } } : {}),
            messages: [
              { role: 'system', content: `${VOCABULARY_SYSTEM_INSTRUCTION}\n${OPENAI_JSON_STRUCTURE_HINT}` },
              { role: 'user', content: prompt },
            ],
          });
        res = await fetch(endpoint, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: makeBody(true),
        });
        if (!res.ok && res.status === 400) {
          const previewErr = await res.clone().text().catch(() => '');
          if (previewErr.toLowerCase().includes('response_format')) {
            res = await fetch(endpoint, {
              method: 'POST',
              signal: controller.signal,
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
              },
              body: makeBody(false),
            });
          }
        }
      } else {
        res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            model,
            input: prompt,
            system_instruction: VOCABULARY_SYSTEM_INSTRUCTION,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: VOCABULARY_RESPONSE_SCHEMA,
            },
            generation_config: {
              max_output_tokens: 8192,
              ...(thinkingLevel ? { thinking_level: thinkingLevel } : {}),
            },
          }),
        });
      }
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const info = classifyError(res.status, errText, model);
        lastErrorInfo = info;
        console.error('[edge/generate-vocabulary] upstream error:', {
          provider,
          model,
          status: res.status,
          code: info.code,
          detail: sanitizeDetail(errText),
        });
        if (info.retryable && attempts <= RETRY_DELAYS_MS.length) {
          await sleep(RETRY_DELAYS_MS[attempts - 1]);
          continue;
        }
        return jsonResponse({
          ok: false,
          errorCode: info.code,
          message: info.message,
          rateLimited: info.rateLimited,
          attempts,
        });
      }

      const json = (await res.json()) as Record<string, unknown>;
      const rawText = (
        isOpenAiCompatible ? extractOpenAiContent(json) : extractOutputTextFromInteraction(json)
      ).trim();
      if (!rawText || rawText.startsWith('```')) {
        const info = classifyError(null, 'invalid_json', model);
        return jsonResponse({
          ok: false,
          errorCode: info.code,
          message: info.message,
          rateLimited: false,
          attempts,
        });
      }

      let parsed: { items?: Array<Record<string, unknown>> };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const info = classifyError(null, 'invalid_json', model);
        return jsonResponse({
          ok: false,
          errorCode: info.code,
          message: info.message,
          rateLimited: false,
          attempts,
        });
      }

      if (!parsed || !Array.isArray(parsed.items)) {
        const info = classifyError(null, 'invalid_json', model);
        return jsonResponse({
          ok: false,
          errorCode: info.code,
          message: info.message,
          rateLimited: false,
          attempts,
        });
      }

      const nowIso = new Date().toISOString();
      const byWord = new Map<string, Record<string, unknown>>();
      for (let i = 0; i < parsed.items.length; i++) {
        const raw = parsed.items[i] || {};
        const word = String(raw.word || words[i] || '').trim();
        if (!word) continue;
        const kana = String(raw.kana || '').trim();
        const meaningUz = String(raw.meaningUz || '').trim();
        const conf = Number(raw.confidence);
        const confidence = Number.isFinite(conf) ? Math.max(0, Math.min(1, Number(conf.toFixed(2)))) : 0.5;
        const ambiguous = raw.status === 'needs_review' || confidence < 0.7 || !kana || !meaningUz;
        const rawNote = String(raw.note || '').trim();

        byWord.set(word, {
          id: deterministicUuid(`${importId}::${lesson}::${word}`),
          importId,
          lesson,
          word,
          kana,
          romaji: String(raw.romaji || '').trim(),
          meaningUz,
          kanjiParts: Array.isArray(raw.kanjiParts) ? raw.kanjiParts : [],
          associationUz: String(raw.associationUz || '').trim(),
          exampleJapanese: String(raw.exampleJapanese || '').trim(),
          exampleKana: String(raw.exampleKana || '').trim(),
          exampleUz: String(raw.exampleUz || '').trim(),
          note: ambiguous
            ? rawNote || 'O‘qilish yoki ma’no kontekstsiz noaniq (tekshirish kerak).'
            : rawNote,
          confidence: ambiguous ? Math.min(confidence, 0.65) : confidence,
          status: ambiguous ? 'needs_review' : 'ready',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const items: Array<Record<string, unknown>> = [];
      const failedWords: Array<{ word: string; reason: string }> = [];
      for (const w of words) {
        const item = byWord.get(w);
        if (item) items.push(item);
        else failedWords.push({ word: w, reason: 'Gemini ushbu so‘z uchun javob qaytarmadi.' });
      }

      // Optional server-side Supabase DB persistence when Authorization JWT is forwarded
      const authHeader = req.headers.get('authorization');
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
      if (authHeader && supabaseUrl && supabaseAnonKey && body.persistOnServer === true) {
        const sb = createClient(supabaseUrl, supabaseAnonKey, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data: userData } = await sb.auth.getUser();
        const userId = userData.user?.id;
        if (userId && items.length > 0) {
          const vocabRows = items.map((v) => ({
            id: v.id,
            user_id: userId,
            import_id: v.importId,
            lesson: v.lesson,
            word: v.word,
            kana: v.kana,
            romaji: v.romaji,
            meaning_uz: v.meaningUz,
            kanji_parts_json: v.kanjiParts,
            association_uz: v.associationUz,
            example_japanese: v.exampleJapanese,
            example_kana: v.exampleKana,
            example_uz: v.exampleUz,
            note: v.note,
            confidence: v.confidence,
            status: v.status,
            created_at: v.createdAt,
            updated_at: v.updatedAt,
          }));
          await sb.from('vocabulary').upsert(vocabRows, { onConflict: 'import_id,lesson,word' });

          const cardRows = items.flatMap((v) =>
            generateStudyCardsLocal(v, nowIso).map((sc) => ({
              id: sc.id,
              user_id: userId,
              vocabulary_id: sc.vocabularyId,
              card_type: sc.cardType,
              front_json: sc.frontJson,
              back_json: sc.backJson,
              attempts: 0,
              correct_count: 0,
              wrong_count: 0,
              next_review_at: sc.nextReviewAt,
              last_reviewed_at: null,
              created_at: sc.createdAt,
            }))
          );
          if (cardRows.length > 0) {
            await sb.from('study_cards').upsert(cardRows, { onConflict: 'vocabulary_id,card_type' });
          }
        }
      }

      return jsonResponse({ ok: true, items, failedWords, attempts, model });
    } catch (err) {
      clearTimeout(timer);
      const info = classifyError(null, err instanceof Error ? err.message : String(err), model);
      lastErrorInfo = info;
      if (info.retryable && attempts <= RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempts - 1]);
        continue;
      }
      return jsonResponse({
        ok: false,
        errorCode: info.code,
        message: info.message,
        rateLimited: info.rateLimited,
        attempts,
      });
    }
  }

  return jsonResponse({
    ok: false,
    errorCode: lastErrorInfo?.code || 'unknown',
    message: lastErrorInfo?.message || 'Kutilmagan server xatoligi.',
    rateLimited: Boolean(lastErrorInfo?.rateLimited),
    attempts,
  });
});
