export type GeminiErrorCode =
  | 'missing_server_config'
  | 'invalid_api_key'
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

  if (lower.includes('missing_server_config') || lower.includes('gemini_api_key sozlanmagan')) {
    return {
      code: 'missing_server_config',
      message:
        'Serverda GEMINI_API_KEY sozlanmagan. Uni Supabase Edge Function Secret yoki server environment variable ga qo‘shing.',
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
    (status === 400 && (lower.includes('api key') || lower.includes('api_key'))) ||
    status === 401
  ) {
    return {
      code: 'invalid_api_key',
      message:
        'API key noto‘g‘ri. Yangi Google AI Studio loyihasidagi GEMINI_API_KEY qiymatini tekshiring.',
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (
    lower.includes('billing') ||
    lower.includes('payment') ||
    status === 402 ||
    (status === 403 && lower.includes('bill'))
  ) {
    return {
      code: 'billing_required',
      message:
        'Billing kerak: ushbu Google AI Studio loyihasi yoki model uchun to‘lov hisobi (billing) talab qilinadi.',
      retryable: false,
      isRateLimit: false,
      status,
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
      message: `Model topilmadi${label}: ushbu Google AI Studio loyihasida mavjud emas yoki GEMINI_MODEL nomi noto‘g‘ri.`,
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (
    lower.includes('per_day') ||
    lower.includes('per day') ||
    lower.includes('daily') ||
    lower.includes('rpd') ||
    lower.includes('daily quota')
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
    lower.includes('quota')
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
      message: `Supabase saqlash xatosi: ${rawMessage}`,
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  if (status === 403) {
    return {
      code: 'invalid_api_key',
      message: 'API key noto‘g‘ri yoki ruxsat berilmadi (403).',
      retryable: false,
      isRateLimit: false,
      status,
    };
  }

  return {
    code: 'unknown',
    message: rawMessage || 'Kutilmagan API xatoligi yuz berdi.',
    retryable: false,
    isRateLimit: false,
    status,
  };
}
