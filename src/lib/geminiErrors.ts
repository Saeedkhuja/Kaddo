export type GeminiErrorCode =
  | 'missing_server_config'
  | 'invalid_api_key'
  | 'free_tier_verification_required'
  | 'model_not_found'
  | 'billing_required'
  | 'rate_limit'
  | 'daily_quota_exhausted'
  | 'invalid_json'
  | 'timeout'
  | 'supabase_save_error'
  | 'ambiguous_reading'
  | 'network_error'
  | 'cancelled'
  | 'unknown';

export interface ClassifiedGeminiError {
  code: GeminiErrorCode;
  message: string;
  retryable: boolean;
  isRateLimit: boolean;
  status: number | null;
}

export class GeminiClassifiedError extends Error {
  readonly code: GeminiErrorCode;
  readonly retryable: boolean;
  readonly isRateLimit: boolean;
  readonly status: number | null;

  constructor(info: ClassifiedGeminiError) {
    super(info.message);
    this.name = 'GeminiClassifiedError';
    this.code = info.code;
    this.retryable = info.retryable;
    this.isRateLimit = info.isRateLimit;
    this.status = info.status;
  }
}

export function sanitizeErrorDetail(raw: string, maxLen = 240): string {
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

export function extractErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const obj = err as { status?: unknown; statusCode?: unknown; message?: unknown };
  if (typeof obj.status === 'number') return obj.status;
  if (typeof obj.statusCode === 'number') return obj.statusCode;
  const msg = typeof obj.message === 'string' ? obj.message : '';
  const match = msg.match(/\b(400|401|402|403|404|408|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

export function classifyGeminiError(
  err: unknown,
  modelName = ''
): ClassifiedGeminiError {
  if (err instanceof GeminiClassifiedError) {
    return {
      code: err.code,
      message: err.message,
      retryable: err.retryable,
      isRateLimit: err.isRateLimit,
      status: err.status,
    };
  }

  const status = extractErrorStatus(err);
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lower = rawMessage.toLowerCase();
  const safeDetail = sanitizeErrorDetail(rawMessage);
  const detailSuffix = safeDetail ? ` (${status ? `HTTP ${status}: ` : ''}${safeDetail})` : '';

  if (lower.includes('missing_server_config') || lower.includes('gemini_api_key sozlanmagan')) {
    return {
      code: 'missing_server_config',
      message:
        'Serverda GEMINI_API_KEY sozlanmagan. Uni Supabase Edge Function Secret yoki server environment variable ga qo‘shing (yoki OmniRoute uchun AI_BASE_URL + AI_API_KEY kiriting).',
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (
    lower.includes('cancelled') ||
    lower.includes('to‘xtatildi') ||
    (err instanceof DOMException && err.name === 'AbortError' && lower.includes('cancel'))
  ) {
    return {
      code: 'cancelled',
      message: 'Jarayon foydalanuvchi tomonidan to‘xtatildi.',
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('incorrect api key') ||
    (status === 400 && (lower.includes('api key') || lower.includes('api_key'))) ||
    status === 401
  ) {
    return {
      code: 'invalid_api_key',
      message:
        'API key noto‘g‘ri. Serverdagi GEMINI_API_KEY yoki AI_API_KEY qiymatini tekshiring.',
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  // Google AI Studio Free Tier project/account QR verification (403) contains "aistudio.google.com/billing"
  // in its text — detect verification BEFORE checking billing keywords!
  if (
    lower.includes('free_tier_verification_required') ||
    lower.includes('must be verified') ||
    lower.includes('aistudio.google.com/verify') ||
    lower.includes('account verification required') ||
    lower.includes('verify your account')
  ) {
    return {
      code: 'free_tier_verification_required',
      message: `Google AI Studio loyihasini telefon (QR-kod) orqali tasdiqlash kerak (karta/billing ulash shart emas): https://aistudio.google.com/projects — "Verify project" tugmasini bosing.${detailSuffix}`,
      retryable: false,
      isRateLimit: false,
      status: status ?? 403,
    };
  }

  if (
    status === 404 ||
    lower.includes('model not found') ||
    lower.includes('is not found for api version') ||
    lower.includes('not supported for') ||
    (status === 403 && lower.includes('model'))
  ) {
    const label = modelName ? ` (${modelName})` : '';
    return {
      code: 'model_not_found',
      message: `Model topilmadi${label}: ushbu Google AI Studio loyihasida mavjud emas yoki GEMINI_MODEL nomi noto‘g‘ri.${detailSuffix}`,
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  // Zero free-tier quota (limit: 0) means the selected model has no free quota on this project/tier
  const hasZeroQuotaLimit =
    lower.includes('limit: 0') ||
    lower.includes('"quota_limit_value":"0"') ||
    lower.includes('"quota_limit_value": "0"') ||
    lower.includes('free_tier_requests, limit: 0');
  if (
    hasZeroQuotaLimit &&
    (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota'))
  ) {
    const label = modelName || 'tanlangan model';
    return {
      code: 'billing_required',
      message: `Billing yoki boshqa model kerak: "${label}" uchun joriy loyihada Free Tier kvotasi 0 (limit: 0).${detailSuffix}`,
      retryable: false,
      isRateLimit: false,
      status: status ?? 429,
    };
  }

  // Check daily/RPM 429 rate-limit errors BEFORE generic "billing" keyword because Google's
  // standard 429 text always says "please check your plan and billing details".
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
      isRateLimit: true,
      status: status ?? 429,
    };
  }

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('resource exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota exceeded')
  ) {
    return {
      code: 'rate_limit',
      message: 'API limiti yetdi, keyinroq davom ettirish mumkin',
      retryable: true,
      isRateLimit: true,
      status: status ?? 429,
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
      message: `Billing kerak: ushbu Google AI Studio loyihasi yoki model uchun to‘lov hisobi (billing) talab qilinadi.${detailSuffix}`,
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (
    lower.includes('invalid_json') ||
    lower.includes('json noto‘g‘ri') ||
    lower.includes('json parse') ||
    lower.includes('unexpected token')
  ) {
    return {
      code: 'invalid_json',
      message: 'JSON noto‘g‘ri: Gemini javobi yaroqli JSON formatida kelmadi.',
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (
    status === 408 ||
    status === 504 ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    (err instanceof DOMException && err.name === 'AbortError')
  ) {
    return {
      code: 'timeout',
      message: 'Timeout: Gemini API javobi belgilangan vaqt ichida kelmadi.',
      retryable: true,
      isRateLimit: false,
      status: status ?? 504,
    };
  }

  if (status === 500 || status === 502 || status === 503) {
    return {
      code: 'network_error',
      message: `Vaqtinchalik Gemini xatosi (HTTP ${status}). Qayta urinilmoqda.`,
      retryable: true,
      isRateLimit: false,
      status,
    };
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('enotfound') ||
    lower.includes('socket hang up')
  ) {
    return {
      code: 'network_error',
      message: 'Vaqtinchalik tarmoq xatoligi: server bilan aloqa uzildi.',
      retryable: true,
      isRateLimit: false,
      status,
    };
  }

  if (lower.includes('supabase') || lower.includes('pgrst') || lower.includes('postgres')) {
    return {
      code: 'supabase_save_error',
      message: `Supabase saqlash xatosi: ${safeDetail}`,
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (status === 403) {
    return {
      code: 'invalid_api_key',
      message: `API key yoki loyihaga ruxsat berilmadi (HTTP 403).${detailSuffix}`,
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  return {
    code: 'unknown',
    message: safeDetail || 'Kutilmagan API xatoligi yuz berdi.',
    retryable: false,
    isRateLimit: false,
    status,
  };
}
