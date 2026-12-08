// Frontend Gemini API client:
// NEVER imports @google/genai, NEVER stores or transmits an API key in the browser.
// Routes every request exclusively through Supabase Edge Function ('generate-vocabulary')
// or server endpoint ('/api/generate-vocabulary').

import { Card, ExampleSentence, VocabularyItem } from '../types';
import { BatchApiErrorPayload, BatchApiSuccessPayload } from './importOrchestrator';
import { getSupabaseClient } from './supabase';

export interface GeneratedCardData {
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
  examples: ExampleSentence[];
}

export interface ServerAiHealthResult {
  ok: boolean;
  configured: boolean;
  provider?: string;
  model: string;
  message?: string;
  errorCode?: string;
}

export class CancelledError extends Error {
  constructor() {
    super('Jarayon foydalanuvchi tomonidan to‘xtatildi.');
    this.name = 'CancelledError';
  }
}

async function invokeServerEndpoint<T>(
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const client = getSupabaseClient();
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  // When running locally (e.g. Vite dev/preview with local OmniRoute or .env.local),
  // prefer the local /api/generate-vocabulary server if it is configured.
  if (isLocalHost) {
    try {
      const localRes = await fetch('/api/generate-vocabulary', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (localRes.ok) {
        const parsed = (await localRes.json().catch(() => null)) as Record<string, unknown> | null;
        if (
          parsed &&
          typeof parsed.ok === 'boolean' &&
          parsed.errorCode !== 'missing_server_config'
        ) {
          return parsed as T;
        }
      }
    } catch (err) {
      if (signal?.aborted) {
        throw new CancelledError();
      }
    }
  }

  // Prefer Supabase Edge Function when configured (unless Edge Function is unavailable and /api handles it)
  if (client) {
    try {
      const { data: sessionData } = await client.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      const cfgUrl = (client as unknown as { supabaseUrl?: string }).supabaseUrl;
      const cfgKey = (client as unknown as { supabaseKey?: string }).supabaseKey;

      if (cfgUrl && cfgKey) {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          apikey: cfgKey,
        };
        const bearerToken = accessToken || (cfgKey.split('.').length === 3 ? cfgKey : '');
        if (bearerToken) {
          headers.Authorization = `Bearer ${bearerToken}`;
        }

        const res = await fetch(`${cfgUrl}/functions/v1/generate-vocabulary`, {
          method: 'POST',
          signal,
          headers,
          body: JSON.stringify(body),
        });

        // If Edge Function is deployed and configured, return its structured JSON directly;
        // if missing_server_config, allow fallback to Vercel /api/generate-vocabulary in case env vars live on Vercel.
        if (res.status !== 404) {
          const parsed = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          if (
            parsed &&
            typeof parsed.ok === 'boolean' &&
            parsed.errorCode !== 'missing_server_config'
          ) {
            return parsed as T;
          }
        }
      }
    } catch (err) {
      if (signal?.aborted) {
        throw new CancelledError();
      }
      // Fall through to /api/generate-vocabulary on localhost or Vercel serverless
      if (!isLocalHost && typeof window === 'undefined') {
        throw err;
      }
    }
  }

  // Fallback to Vercel Serverless / Vite Server Middleware (/api/generate-vocabulary)
  const apiRes = await fetch('/api/generate-vocabulary', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!apiRes.ok && apiRes.status >= 500) {
    const text = await apiRes.text().catch(() => '');
    throw new Error(text || `Server xatoligi (${apiRes.status})`);
  }

  return (await apiRes.json()) as T;
}

export async function checkServerAiHealth(): Promise<ServerAiHealthResult> {
  try {
    return await invokeServerEndpoint<ServerAiHealthResult>({ action: 'health' });
  } catch (err) {
    return {
      ok: false,
      configured: false,
      model: '',
      errorCode: 'network_error',
      message:
        err instanceof Error
          ? err.message
          : 'Server AI endpointi bilan bog‘lanib bo‘lmadi.',
    };
  }
}

export async function requestVocabularyBatchFromServer(params: {
  importId: string;
  batchId: string;
  batchIndex: number;
  lesson: string;
  words: string[];
  persistOnServer?: boolean;
  signal?: AbortSignal;
}): Promise<BatchApiSuccessPayload | BatchApiErrorPayload> {
  if (params.signal?.aborted) {
    throw new CancelledError();
  }

  try {
    return await invokeServerEndpoint<BatchApiSuccessPayload | BatchApiErrorPayload>(
      {
        action: 'generate_batch',
        importId: params.importId,
        batchId: params.batchId,
        batchIndex: params.batchIndex,
        lesson: params.lesson,
        words: params.words,
        persistOnServer: Boolean(params.persistOnServer),
      },
      params.signal
    );
  } catch (err) {
    if (params.signal?.aborted || err instanceof CancelledError) {
      throw new CancelledError();
    }
    return {
      ok: false,
      errorCode: 'network_error',
      message:
        err instanceof Error
          ? err.message
          : 'Server bilan aloqa uzildi. Qayta urinib ko‘ring.',
      rateLimited: false,
    };
  }
}

function vocabToGeneratedCard(item: VocabularyItem): GeneratedCardData {
  const partsDesc = item.kanjiParts
    .map((p) => `${p.kanji} (${p.meaningUz})`)
    .join(' + ');
  const mnemonic = [item.associationUz, partsDesc ? `Qismlar: ${partsDesc}` : '']
    .filter(Boolean)
    .join(' • ');

  return {
    kanji: item.word,
    reading: item.kana,
    meaning: item.meaningUz,
    mnemonic,
    note: [item.romaji ? `Romaji: ${item.romaji}` : '', item.note || '']
      .filter(Boolean)
      .join(' | '),
    examples: item.exampleJapanese
      ? [
          {
            ja: item.exampleJapanese,
            reading: item.exampleKana,
            uz: item.exampleUz,
          },
        ]
      : [],
  };
}

export async function generateSingleCardWithGemini(
  word: string,
  lesson = 'Umumiy'
): Promise<GeneratedCardData> {
  const res = await requestVocabularyBatchFromServer({
    importId: `single_${Date.now()}`,
    batchId: `batch_single_${Date.now()}`,
    batchIndex: 0,
    lesson,
    words: [word.trim()],
  });

  if (!res.ok) {
    throw new Error(res.message);
  }
  const first = res.items[0];
  if (!first) {
    throw new Error(res.failedWords[0]?.reason || 'Karta yaratib bo‘lmadi.');
  }
  return vocabToGeneratedCard(first);
}

/**
 * Re-verifies existing cards sequentially through the server endpoint (max 10 per batch)
 * while preserving card IDs and SM-2 progress completely intact.
 */
export async function auditAndFixCardsWithGemini(
  cardsToFix: Card[],
  onBatchFixed?: (updatedBatch: Card[]) => void,
  onProgress?: (done: number, total: number) => void,
  externalSignal?: AbortSignal
): Promise<Card[]> {
  if (cardsToFix.length === 0) return [];

  const CHUNK_SIZE = 10;
  const updatedAll: Card[] = [];

  for (let i = 0; i < cardsToFix.length; i += CHUNK_SIZE) {
    if (externalSignal?.aborted) {
      throw new CancelledError();
    }

    const chunk = cardsToFix.slice(i, i + CHUNK_SIZE);
    const words = chunk.map((c) => c.kanji.trim()).filter(Boolean);
    const lesson = chunk[0]?.deck || 'Umumiy';

    const res = await requestVocabularyBatchFromServer({
      importId: `audit_${Date.now()}_${i}`,
      batchId: `audit_batch_${i}`,
      batchIndex: Math.floor(i / CHUNK_SIZE),
      lesson,
      words,
      signal: externalSignal,
    });

    if (!res.ok) {
      throw new Error(res.message);
    }

    const nowIso = new Date().toISOString();
    const mergedBatch: Card[] = [];

    chunk.forEach((orig, idx) => {
      const matched = res.items.find((r) => r.word === orig.kanji) || res.items[idx];
      if (matched) {
        const gen = vocabToGeneratedCard(matched);
        mergedBatch.push({
          ...orig,
          kanji: orig.kanji,
          reading: gen.reading || orig.reading,
          meaning: gen.meaning || orig.meaning,
          mnemonic: gen.mnemonic || orig.mnemonic,
          note: gen.note || orig.note,
          examples: gen.examples,
          compounds: gen.examples.map((ex) => `EX|${JSON.stringify(ex)}`),
          updatedAt: nowIso,
        });
      }
    });

    if (mergedBatch.length > 0) {
      updatedAll.push(...mergedBatch);
      onBatchFixed?.(mergedBatch);
    }

    onProgress?.(Math.min(cardsToFix.length, i + chunk.length), cardsToFix.length);
  }

  return updatedAll;
}
