import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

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

export async function handleTtsNodeRequest(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
  envLookup: (name: string) => string | undefined = (n) => process.env[n]
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, message: 'Method not allowed' });
    return;
  }

  const apiKey = (envLookup('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    sendJson(res, 503, { ok: false, message: 'Serverda GEMINI_API_KEY sozlanmagan' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { ok: false, message: 'JSON noto‘g‘ri' });
    return;
  }

  const text = String(body.text || '').trim();
  const voice = String(body.voice || 'Charon').trim() || 'Charon';
  if (!text) {
    sendJson(res, 400, { ok: false, message: 'Matn bo‘sh' });
    return;
  }

  const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
  for (const modelId of TTS_MODELS) {
    try {
      const interaction = await ai.interactions.create(
        {
          model: modelId,
          store: false,
          input: [
            {
              type: 'user_input',
              content: [
                {
                  type: 'text',
                  text,
                  annotations: [
                    {
                      type: 'speech_metadata',
                      style: 'clear, calm, natural Japanese pronunciation',
                    },
                  ],
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice }],
          },
        },
        { timeout_ms: 12_000 }
      );

      if (interaction.output_audio?.data) {
        sendJson(res, 200, {
          ok: true,
          data: interaction.output_audio.data,
          mimeType: interaction.output_audio.mime_type || 'audio/wav',
          model: modelId,
        });
        return;
      }
    } catch {
      // try fallback TTS model
    }
  }

  sendJson(res, 502, { ok: false, message: 'Gemini TTS audio yaratilmadi' });
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  await handleTtsNodeRequest(req, res);
}
