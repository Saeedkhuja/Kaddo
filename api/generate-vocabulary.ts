import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  executeVocabularyBatch,
  resolveServerAiConfig,
} from '../src/lib/geminiServerCore.ts';
import { classifyGeminiError, sanitizeErrorDetail } from '../src/lib/geminiErrors.ts';

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

export async function handleGenerateVocabularyNodeRequest(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
  envLookup: (name: string) => string | undefined = (n) => process.env[n]
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, errorCode: 'unknown', message: 'Method not allowed' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, {
      ok: false,
      errorCode: 'invalid_json',
      message: 'So‘rov JSON formati noto‘g‘ri.',
      rateLimited: false,
    });
    return;
  }

  const action = String(body.action || 'generate_batch');

  const configuredModelHint =
    (envLookup('AI_MODEL') || envLookup('GEMINI_MODEL') || '').trim();

  if (action === 'health') {
    try {
      const cfg = resolveServerAiConfig(envLookup);
      sendJson(res, 200, {
        ok: true,
        configured: true,
        provider: cfg.provider,
        model: cfg.model,
      });
    } catch (err) {
      const info = classifyGeminiError(err, configuredModelHint);
      sendJson(res, 200, {
        ok: false,
        configured: false,
        model: configuredModelHint,
        errorCode: info.code,
        message: info.message,
      });
    }
    return;
  }

  let cfg;
  try {
    cfg = resolveServerAiConfig(envLookup);
  } catch (err) {
    const info = classifyGeminiError(err, configuredModelHint);
    sendJson(res, 200, {
      ok: false,
      errorCode: info.code,
      message: info.message,
      rateLimited: false,
    });
    return;
  }

  const words = Array.isArray(body.words)
    ? body.words.map((w) => String(w || '').trim()).filter(Boolean)
    : [];

  if (words.length === 0 || words.length > 10) {
    sendJson(res, 400, {
      ok: false,
      errorCode: 'unknown',
      message: 'Har bir batchda 1 dan 10 tagacha so‘z bo‘lishi kerak.',
      rateLimited: false,
    });
    return;
  }

  const importId = String(body.importId || `import_${Date.now()}`);
  const lesson = String(body.lesson || 'Umumiy').trim() || 'Umumiy';

  const controller = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const result = await executeVocabularyBatch({
      importId,
      lesson,
      words,
      config: cfg,
      signal: controller.signal,
    });
    sendJson(res, 200, {
      ok: true,
      items: result.items,
      failedWords: result.failedWords,
      attempts: result.attempts,
      model: result.model,
    });
  } catch (err) {
    const info = classifyGeminiError(err, cfg.model);
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    console.error('[api/generate-vocabulary] batch failed:', {
      model: cfg.model,
      errorCode: info.code,
      status: info.status,
      detail: sanitizeErrorDetail(rawMsg),
    });
    sendJson(res, 200, {
      ok: false,
      errorCode: info.code,
      message: info.message,
      rateLimited: info.isRateLimit,
    });
  }
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  await handleGenerateVocabularyNodeRequest(req, res);
}
