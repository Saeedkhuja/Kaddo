import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  classifyGeminiError,
} from '../src/lib/geminiErrors.ts';
import {
  buildOpenAiChatCompletionsUrl,
  executeVocabularyBatch,
  resolveServerAiConfig,
  resolveServerGeminiConfig,
} from '../src/lib/geminiServerCore.ts';
import { runImportBatches } from '../src/lib/importOrchestrator.ts';
import { parseVocabularyInput } from '../src/lib/parser.ts';
import { generateStudyCardsForVocabulary } from '../src/lib/studyCardGenerator.ts';
import type { ImportBatchRecord, ImportRecord, VocabularyItem } from '../src/types.ts';

function makeMockGeminiResponse(words: string[], ambiguousWords: Set<string> = new Set()): string {
  return JSON.stringify({
    items: words.map((w) => {
      if (ambiguousWords.has(w)) {
        return {
          word: w,
          kana: '',
          romaji: '',
          meaningUz: '',
          kanjiParts: [],
          associationUz: '',
          exampleJapanese: '',
          exampleKana: '',
          exampleUz: '',
          status: 'needs_review',
          confidence: 0.4,
          note: 'O‘qilish kontekstsiz noaniq (bir nechta variant mavjud).',
        };
      }
      return {
        word: w,
        kana: 'かな',
        romaji: 'kana',
        meaningUz: `${w} ma’nosi`,
        kanjiParts: [{ kanji: w[0] || w, meaningUz: 'qism' }],
        associationUz: `${w} eslab qolish`,
        exampleJapanese: `毎日${w}を使います。`,
        exampleKana: `まいにち${w}をつかいます。`,
        exampleUz: `Har kuni ${w} ishlataman.`,
        status: 'ready',
        confidence: 0.95,
      };
    }),
  });
}

function buildImportSetup(words: string[], lesson = '1') {
  const now = new Date().toISOString();
  const importId = '11111111-1111-4111-8111-111111111111';
  const importRecord: ImportRecord = {
    id: importId,
    lesson,
    rawText: words.join(', '),
    totalWords: words.length,
    completedWords: 0,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
  const batches: ImportBatchRecord[] = [];
  for (let i = 0; i < words.length; i += 10) {
    batches.push({
      id: `batch-${i / 10}`,
      importId,
      batchIndex: i / 10,
      words: words.slice(i, i + 10),
      status: 'pending',
      attempts: 0,
      lastError: '',
      nextRetryAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }
  return { importRecord, batches };
}

test('1. Local parser cleans exact user sample header, commas, 、, newlines, and 。 while preserving order', () => {
  const sample = `第一1課の言葉提出:

完了, 手続き, 返却, 貸し出し, 発行 ,
再発行, 可能, 状況, 可笑しい, 開館,
閉館, 休館, 休館日, 平日, 祝日, 案内,
年末年始, 翌日, 前日, 使用, 内容,児童,
大人, 都市, 市民, なお, ただし, ただ,
工事, 用紙, 記入, 連絡先, 提出,窓口,
預かる, 預ける, 変更, 変換, 開発, 身分,
身分証明書, 塩, 報告、報告書, 鉄, 打つ,
追いかける、来店, ポスト, 誠に。`;

  const parsed = parseVocabularyInput(sample);
  assert.equal(parsed.lesson, '1');
  assert.equal(parsed.lessonNumber, 1);
  assert.equal(parsed.headerRemoved, '第一1課の言葉提出');
  assert.equal(parsed.words.length, 50);
  assert.equal(parsed.duplicateCount, 0);
  assert.equal(parsed.words[0], '完了');
  assert.equal(parsed.words[21], '児童');
  assert.equal(parsed.words[32], '提出'); // real word '提出' preserved despite header having '言葉提出'
  assert.equal(parsed.words[33], '窓口');
  assert.equal(parsed.words[42], '報告');
  assert.equal(parsed.words[43], '報告書');
  assert.equal(parsed.words[46], '追いかける');
  assert.equal(parsed.words[47], '来店');
  assert.equal(parsed.words[49], '誠に');
  assert.equal(parsed.batches.length, 5);
  assert.deepEqual(parsed.batches.map((b) => b.length), [10, 10, 10, 10, 10]);
});

test('2. Local parser handles newline-separated words, periods, mixed commas, and duplicate detection', () => {
  const raw = `Lesson 4:\n水\n火, 木、水.\n土\n金\n火。`;
  const parsed = parseVocabularyInput(raw);
  assert.equal(parsed.lesson, '4');
  assert.deepEqual(parsed.words, ['水', '火', '木', '土', '金']);
  assert.equal(parsed.duplicateCount, 2);
  assert.deepEqual(parsed.duplicates, [
    { word: '水', count: 2 },
    { word: '火', count: 2 },
  ]);
});

test('3. 5-word import creates 5 vocabulary items and 30 local study cards (6 types each)', async () => {
  const words = ['完了', '手続き', '返却', '貸し出し', '発行'];
  const { importRecord, batches } = buildImportSetup(words, '1');
  const persistedBatches: number[] = [];

  const res = await runImportBatches({
    importRecord,
    batches,
    onBatchPersist: (p) => {
      persistedBatches.push(p.batch.batchIndex);
    },
    callBatchApi: async (p) => {
      const batchRes = await executeVocabularyBatch({
        importId: p.importId,
        lesson: p.lesson,
        words: p.words,
        config: { apiKey: 'test-key-never-exposed', model: 'gemini-2.5-flash-lite' },
        invoker: async ({ model }) => {
          assert.equal(model, 'gemini-2.5-flash-lite');
          return makeMockGeminiResponse(p.words);
        },
      });
      return { ok: true, ...batchRes };
    },
  });

  assert.equal(res.importRecord.status, 'completed');
  assert.equal(res.vocabularyItems.length, 5);
  assert.equal(res.studyCards.length, 30);
  assert.deepEqual(persistedBatches, [0]);

  const cardTypes = new Set(res.studyCards.map((c) => c.cardType));
  assert.equal(cardTypes.size, 6);
  const cloze = res.studyCards.find((c) => c.cardType === 'example_cloze');
  assert.ok(cloze && String(cloze.frontJson.clozeJapanese).includes('＿＿＿＿'));
});

test('4. 100-word import runs in 10 sequential batches with concurrency = 1', async () => {
  const words = Array.from({ length: 100 }, (_, i) => `言葉${i + 1}`);
  const { importRecord, batches } = buildImportSetup(words, '2');
  assert.equal(batches.length, 10);

  let activeRequests = 0;
  let maxConcurrent = 0;
  const persistCount: number[] = [];

  const res = await runImportBatches({
    importRecord,
    batches,
    onBatchPersist: (p) => {
      persistCount.push(p.vocabularyItems.length);
    },
    callBatchApi: async (p) => {
      activeRequests += 1;
      maxConcurrent = Math.max(maxConcurrent, activeRequests);
      await new Promise((r) => setTimeout(r, 2));
      const batchRes = await executeVocabularyBatch({
        importId: p.importId,
        lesson: p.lesson,
        words: p.words,
        config: { apiKey: 'test-key', model: 'gemini-2.5-flash-lite' },
        invoker: async () => makeMockGeminiResponse(p.words),
      });
      activeRequests -= 1;
      return { ok: true, ...batchRes };
    },
  });

  assert.equal(maxConcurrent, 1);
  assert.equal(persistCount.length, 10);
  assert.equal(res.vocabularyItems.length, 100);
  assert.equal(res.studyCards.length, 600);
  assert.equal(res.importRecord.status, 'completed');
});

test('5. Ambiguous word is marked needs_review with lowered confidence, note, and 0 study cards', async () => {
  const words = ['完了', '十分', '案内'];
  const { importRecord, batches } = buildImportSetup(words, '1');

  const res = await runImportBatches({
    importRecord,
    batches,
    onBatchPersist: () => undefined,
    callBatchApi: async (p) => {
      const batchRes = await executeVocabularyBatch({
        importId: p.importId,
        lesson: p.lesson,
        words: p.words,
        config: { apiKey: 'test-key', model: 'gemini-2.5-flash-lite' },
        invoker: async () => makeMockGeminiResponse(p.words, new Set(['十分'])),
      });
      return { ok: true, ...batchRes };
    },
  });

  const ambiguous = res.vocabularyItems.find((v) => v.word === '十分');
  assert.ok(ambiguous);
  assert.equal(ambiguous.status, 'needs_review');
  assert.ok(ambiguous.confidence < 0.7);
  assert.ok(ambiguous.note && ambiguous.note.length > 0);
  assert.equal(generateStudyCardsForVocabulary(ambiguous).length, 0);
  assert.equal(res.studyCards.length, 12); // only 2 ready words * 6 cards
});

test('6. HTTP 429 retries max 2 times (20s, 60s), then stops all remaining batches with rate_limited', async () => {
  const words = Array.from({ length: 30 }, (_, i) => `語${i + 1}`);
  const { importRecord, batches } = buildImportSetup(words, '3');
  const recordedDelays: number[] = [];
  let apiCalls = 0;

  const res = await runImportBatches({
    importRecord,
    batches,
    onBatchPersist: () => undefined,
    callBatchApi: async (p) => {
      try {
        const batchRes = await executeVocabularyBatch({
          importId: p.importId,
          lesson: p.lesson,
          words: p.words,
          config: { apiKey: 'test-key', model: 'gemini-2.5-flash-lite' },
          sleepFn: async (ms) => {
            recordedDelays.push(ms);
          },
          invoker: async () => {
            apiCalls += 1;
            const err = new Error('429 RESOURCE_EXHAUSTED');
            (err as { status?: number }).status = 429;
            throw err;
          },
        });
        return { ok: true, ...batchRes };
      } catch (err) {
        const classified = classifyGeminiError(err);
        return {
          ok: false,
          errorCode: classified.code,
          message: classified.message,
          rateLimited: classified.isRateLimit,
        };
      }
    },
  });

  assert.equal(apiCalls, 3); // 1 initial + max 2 retries
  assert.deepEqual(recordedDelays, [20_000, 60_000]);
  assert.equal(res.haltedByRateLimit, true);
  assert.equal(res.batches[0].status, 'rate_limited');
  assert.equal(res.batches[1].status, 'pending'); // never started!
  assert.equal(res.batches[2].status, 'pending');
  assert.equal(res.errorMessage, 'API limiti yetdi, keyinroq davom ettirish mumkin');
});

test('7. If 3 of 100 words fail, the remaining 97 words and 582 study cards are saved', async () => {
  const words = Array.from({ length: 100 }, (_, i) => `単語${i + 1}`);
  const { importRecord, batches } = buildImportSetup(words, '5');
  const missingSet = new Set(['単語25', '単語57', '単語99']);

  const res = await runImportBatches({
    importRecord,
    batches,
    onBatchPersist: () => undefined,
    callBatchApi: async (p) => {
      const batchRes = await executeVocabularyBatch({
        importId: p.importId,
        lesson: p.lesson,
        words: p.words,
        config: { apiKey: 'test-key', model: 'gemini-2.5-flash-lite' },
        invoker: async () =>
          makeMockGeminiResponse(p.words.filter((w) => !missingSet.has(w))),
      });
      return { ok: true, ...batchRes };
    },
  });

  assert.equal(res.vocabularyItems.length, 97);
  assert.equal(res.studyCards.length, 97 * 6);
  assert.equal(res.failedWords.length, 3);
  assert.deepEqual(
    res.failedWords.map((f) => f.word),
    ['単語25', '単語57', '単語99']
  );
});

test('8. Idempotency after refresh: completed batches are NEVER re-sent on resume', async () => {
  const words = Array.from({ length: 30 }, (_, i) => `漢字${i + 1}`);
  const { importRecord, batches } = buildImportSetup(words, '6');

  // Simulate batch 0 already completed before refresh, batch 1 rate_limited, batch 2 pending
  batches[0].status = 'completed';
  batches[1].status = 'rate_limited';
  batches[2].status = 'pending';

  const existingVocab: VocabularyItem[] = batches[0].words.map((w, idx) => ({
    id: `existing-${idx}`,
    importId: importRecord.id,
    lesson: importRecord.lesson,
    word: w,
    kana: 'かんじ',
    romaji: 'kanji',
    meaningUz: 'belgi',
    kanjiParts: [],
    associationUz: 'eslatma',
    exampleJapanese: `${w}を書く。`,
    exampleKana: 'かく。',
    exampleUz: 'yozmoq.',
    confidence: 0.95,
    status: 'ready',
    createdAt: importRecord.createdAt,
    updatedAt: importRecord.updatedAt,
  }));

  const sentBatchIndexes: number[] = [];
  const res = await runImportBatches({
    importRecord,
    batches,
    existingVocabulary: existingVocab,
    onBatchPersist: () => undefined,
    callBatchApi: async (p) => {
      sentBatchIndexes.push(p.batchIndex);
      const batchRes = await executeVocabularyBatch({
        importId: p.importId,
        lesson: p.lesson,
        words: p.words,
        config: { apiKey: 'test-key', model: 'gemini-2.5-flash-lite' },
        invoker: async () => makeMockGeminiResponse(p.words),
      });
      return { ok: true, ...batchRes };
    },
  });

  assert.deepEqual(sentBatchIndexes, [1, 2]); // Batch 0 skipped!
  assert.equal(res.vocabularyItems.length, 30);
  assert.equal(res.importRecord.status, 'completed');
});

test('9. Specific error classifications & GEMINI_MODEL env handling', () => {
  const cfg = resolveServerGeminiConfig((name) => {
    if (name === 'GEMINI_API_KEY') return 'secret-key-val';
    if (name === 'GEMINI_MODEL') return 'gemini-2.5-flash-lite';
    return undefined;
  });
  assert.equal(cfg.model, 'gemini-2.5-flash-lite');

  const modelNotFound = classifyGeminiError(
    Object.assign(new Error('Model not found'), { status: 404 }),
    'gemini-2.5-flash-lite'
  );
  assert.equal(modelNotFound.code, 'model_not_found');
  assert.match(modelNotFound.message, /Model topilmadi/);

  const invalidKey = classifyGeminiError(
    Object.assign(new Error('API key not valid'), { status: 400 })
  );
  assert.equal(invalidKey.code, 'invalid_api_key');

  const billing = classifyGeminiError(
    Object.assign(new Error('Billing account required'), { status: 403 })
  );
  assert.equal(billing.code, 'billing_required');

  const daily = classifyGeminiError(
    Object.assign(new Error('Quota exceeded for metric requests_per_day'), { status: 429 })
  );
  assert.equal(daily.code, 'daily_quota_exhausted');
  assert.equal(daily.retryable, false);

  const jsonErr = classifyGeminiError(new Error('invalid_json'));
  assert.equal(jsonErr.code, 'invalid_json');

  // Google 403 Free Tier Verification error includes aistudio.google.com/billing — must NOT be misclassified as billing_required
  const verifyErr = classifyGeminiError(
    Object.assign(
      new Error(
        'Project 123 must be verified before it can use the Gemini API Free tier. Verify at https://aistudio.google.com/verify?project=123 or set up billing at https://aistudio.google.com/billing. FREE_TIER_VERIFICATION_REQUIRED'
      ),
      { status: 403 }
    ),
    'gemini-4-hydrogen'
  );
  assert.equal(verifyErr.code, 'free_tier_verification_required');

  // Google 429 RESOURCE_EXHAUSTED includes "please check your plan and billing details" — must stay rate_limit
  const quotaRateErr = classifyGeminiError(
    Object.assign(
      new Error(
        'RESOURCE_EXHAUSTED: You exceeded your current quota, please check your plan and billing details.'
      ),
      { status: 429 }
    ),
    'gemini-4-hydrogen'
  );
  assert.equal(quotaRateErr.code, 'rate_limit');
  assert.equal(quotaRateErr.retryable, true);

  // Google 429 with limit: 0 is non-retryable billing/quota 0 error and strips any leaked key
  const zeroQuotaErr = classifyGeminiError(
    Object.assign(
      new Error(
        'Quota exceeded for metric free_tier_requests, limit: 0 (key=AIzaSySecret1234567890)'
      ),
      { status: 429 }
    ),
    'gemini-4-hydrogen'
  );
  assert.equal(zeroQuotaErr.code, 'billing_required');
  assert.equal(zeroQuotaErr.retryable, false);
  assert.equal(zeroQuotaErr.message.includes('AIzaSy'), false);
});

import { handleGenerateVocabularyNodeRequest } from '../api/generate-vocabulary.ts';
import { Readable, Writable } from 'node:stream';

test('11. Server /api/generate-vocabulary health never leaks GEMINI_API_KEY and enforces config', async () => {
  const callHealth = async (envMap: Record<string, string | undefined>) => {
    const req = Readable.from([JSON.stringify({ action: 'health' })]) as Readable & {
      method?: string;
    };
    req.method = 'POST';

    let bodyStr = '';
    let statusCode = 0;
    const res = new Writable({
      write(chunk, _enc, cb) {
        bodyStr += chunk.toString();
        cb();
      },
    }) as Writable & {
      statusCode: number;
      writableEnded: boolean;
      setHeader: () => void;
    };
    res.statusCode = 200;
    res.setHeader = () => undefined;

    await handleGenerateVocabularyNodeRequest(req as never, res as never, (n) => envMap[n]);
    statusCode = res.statusCode;
    return { statusCode, json: JSON.parse(bodyStr) as Record<string, unknown> };
  };

  const missing = await callHealth({ GEMINI_MODEL: 'gemini-2.5-flash-lite' });
  assert.equal(missing.json.ok, false);
  assert.equal(missing.json.errorCode, 'missing_server_config');

  const okRes = await callHealth({
    GEMINI_API_KEY: 'AIzaSyFakeSecretValueNeverExpose123456',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
  });
  assert.equal(okRes.json.ok, true);
  assert.equal(okRes.json.model, 'gemini-2.5-flash-lite');
  assert.equal(JSON.stringify(okRes.json).includes('AIzaSy'), false);
});

test('10. Frontend source & built bundle NEVER contain GEMINI_API_KEY or @google/genai client usage', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const distAssetsDir = path.resolve(process.cwd(), 'dist/assets');

  // Check client-side files (excluding geminiServerCore.ts which runs server-side only)
  const checkFiles = [
    path.join(srcRoot, 'App.tsx'),
    path.join(srcRoot, 'lib/gemini.ts'),
    path.join(srcRoot, 'lib/tts.ts'),
    path.join(srcRoot, 'lib/storage.ts'),
    path.join(srcRoot, 'lib/supabase.ts'),
    path.join(srcRoot, 'components/SettingsModal.tsx'),
    path.join(srcRoot, 'components/AddWordsTab.tsx'),
  ];

  for (const filePath of checkFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(content.includes('GoogleGenAI'), false, `GoogleGenAI leaked in ${filePath}`);
    assert.equal(content.includes('VITE_GEMINI'), false, `VITE_GEMINI leaked in ${filePath}`);
    assert.equal(content.includes('VITE_AI_API_KEY'), false, `VITE_AI_API_KEY leaked in ${filePath}`);
    assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(content), false, `API key literal in ${filePath}`);
  }

  if (fs.existsSync(distAssetsDir)) {
    const jsFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.js'));
    for (const jf of jsFiles) {
      const bundle = fs.readFileSync(path.join(distAssetsDir, jf), 'utf8');
      assert.equal(
        bundle.includes('generativelanguage.googleapis.com'),
        false,
        `Direct Gemini endpoint leaked in client bundle ${jf}`
      );
      assert.equal(bundle.includes('process.env.GEMINI_API_KEY'), false, `Server env read in ${jf}`);
      assert.equal(bundle.includes('process.env.AI_API_KEY'), false, `Server env read in ${jf}`);
      assert.equal(bundle.includes('import.meta.env.VITE_GEMINI'), false, `VITE_GEMINI in ${jf}`);
      assert.equal(bundle.includes('import.meta.env.VITE_AI_API_KEY'), false, `VITE_AI_API_KEY in ${jf}`);
      assert.equal(
        /AIza[0-9A-Za-z_-]{20,}/.test(bundle),
        false,
        `API key leaked in client bundle ${jf}`
      );
      assert.equal(
        /\bsk-(?:or-v1-)?[0-9A-Za-z_-]{16,}/.test(bundle),
        false,
        `Router secret key leaked in client bundle ${jf}`
      );
    }
  }
});

import http from 'node:http';

test('12. OmniRoute config & URL normalization + OpenAI-compatible /v1/chat/completions batch generation', async () => {
  const omniCfg = resolveServerAiConfig((name) => {
    if (name === 'AI_BASE_URL') return 'http://127.0.0.1:20128/v1';
    if (name === 'AI_API_KEY') return 'sk-omni-test-secret-123456';
    if (name === 'AI_MODEL') return 'auto';
    return undefined;
  });
  assert.equal(omniCfg.provider, 'omniroute');
  assert.equal(omniCfg.model, 'auto');
  assert.equal(
    buildOpenAiChatCompletionsUrl('http://127.0.0.1:20128'),
    'http://127.0.0.1:20128/v1/chat/completions'
  );
  assert.equal(
    buildOpenAiChatCompletionsUrl('https://openrouter.ai/api/v1/'),
    'https://openrouter.ai/api/v1/chat/completions'
  );

  // Ensure sk- keys are redacted in error diagnostics
  const keyErr = classifyGeminiError(
    Object.assign(new Error('Incorrect API key sk-omni-secretvalue999999'), { status: 401 })
  );
  assert.equal(keyErr.code, 'invalid_api_key');
  assert.equal(keyErr.message.includes('sk-omni'), false);

  // Spin up a local mock OmniRoute OpenAI-compatible server and route /api/generate-vocabulary through it
  let seenAuth = '';
  let seenModel = '';
  const server = http.createServer((req, res) => {
    if (req.url !== '/v1/chat/completions' || req.method !== 'POST') {
      res.statusCode = 404;
      res.end();
      return;
    }
    seenAuth = String(req.headers.authorization || '');
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const parsedBody = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        model: string;
        messages: Array<{ role: string; content: string }>;
      };
      seenModel = parsedBody.model;
      const words = ['完了', '手続き', '返却'];
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: makeMockGeminiResponse(words),
              },
            },
          ],
        })
      );
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const mockBaseUrl = `http://127.0.0.1:${address.port}/v1`;

  const envMap: Record<string, string | undefined> = {
    AI_PROVIDER: 'omniroute',
    AI_BASE_URL: mockBaseUrl,
    AI_API_KEY: 'sk-omni-local-secret-987654321',
    AI_MODEL: 'auto',
  };

  try {
    // Health check should report provider='omniroute' and model='auto' without leaking key
    const healthReq = Readable.from([JSON.stringify({ action: 'health' })]) as Readable & {
      method?: string;
    };
    healthReq.method = 'POST';
    let healthBody = '';
    const healthRes = new Writable({
      write(chunk, _enc, cb) {
        healthBody += chunk.toString();
        cb();
      },
    }) as Writable & { statusCode: number; setHeader: () => void };
    healthRes.statusCode = 200;
    healthRes.setHeader = () => undefined;
    await handleGenerateVocabularyNodeRequest(
      healthReq as never,
      healthRes as never,
      (n) => envMap[n]
    );
    const healthJson = JSON.parse(healthBody) as Record<string, unknown>;
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.provider, 'omniroute');
    assert.equal(healthJson.model, 'auto');
    assert.equal(healthBody.includes('sk-omni'), false);

    // Batch generation via mock OmniRoute
    const batchReq = Readable.from([
      JSON.stringify({
        action: 'generate_batch',
        importId: 'omni-import-1',
        lesson: '1',
        words: ['完了', '手続き', '返却'],
      }),
    ]) as Readable & { method?: string };
    batchReq.method = 'POST';
    let batchBody = '';
    const batchRes = new Writable({
      write(chunk, _enc, cb) {
        batchBody += chunk.toString();
        cb();
      },
    }) as Writable & { statusCode: number; writableEnded: boolean; setHeader: () => void };
    batchRes.statusCode = 200;
    batchRes.setHeader = () => undefined;
    await handleGenerateVocabularyNodeRequest(
      batchReq as never,
      batchRes as never,
      (n) => envMap[n]
    );
    const batchJson = JSON.parse(batchBody) as {
      ok: boolean;
      items: VocabularyItem[];
      model: string;
    };
    assert.equal(batchJson.ok, true);
    assert.equal(batchJson.items.length, 3);
    assert.equal(batchJson.items[0].word, '完了');
    assert.equal(seenAuth, 'Bearer sk-omni-local-secret-987654321');
    assert.equal(seenModel, 'auto');
    assert.equal(batchBody.includes('sk-omni'), false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
