// Supabase Edge Function: tts
// Synthesizes Japanese pronunciation server-side using GEMINI_API_KEY secret.

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, message: 'Method not allowed' }, 405);
  }

  const authorized = await isAuthorizedRequest(req);
  if (!authorized) {
    return jsonResponse({ ok: false, message: 'Unauthorized request' }, 401);
  }

  const apiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    return jsonResponse({ ok: false, message: 'Serverda GEMINI_API_KEY sozlanmagan' }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, message: 'JSON noto‘g‘ri' }, 400);
  }

  const text = String(body.text || '').trim();
  const voice = String(body.voice || 'Charon').trim() || 'Charon';
  if (!text) {
    return jsonResponse({ ok: false, message: 'Matn bo‘sh' }, 400);
  }

  for (const modelId of TTS_MODELS) {
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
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
        }),
      });

      if (!res.ok) continue;

      const json = (await res.json()) as Record<string, unknown>;
      const steps = Array.isArray(json.steps) ? json.steps : [];
      let audioData = '';
      let mimeType = 'audio/wav';
      for (const s of steps) {
        const step = s as { type?: string; content?: Array<{ type?: string; data?: string; mime_type?: string }> };
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          const found = step.content.find((c) => c.type === 'audio' && c.data);
          if (found?.data) {
            audioData = found.data;
            mimeType = found.mime_type || 'audio/wav';
          }
        }
      }

      if (audioData) {
        return jsonResponse({ ok: true, data: audioData, mimeType, model: modelId });
      }
    } catch {
      // try next TTS model
    }
  }

  return jsonResponse({ ok: false, message: 'Gemini TTS audio yaratilmadi' }, 502);
});
