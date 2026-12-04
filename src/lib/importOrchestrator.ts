import type {
  ImportBatchRecord,
  ImportRecord,
  StudyCardRecord,
  VocabularyItem,
} from '../types.ts';
import { classifyGeminiError } from './geminiErrors.ts';
import { generateStudyCardsForVocabulary } from './studyCardGenerator.ts';

export interface BatchApiSuccessPayload {
  ok: true;
  items: VocabularyItem[];
  failedWords: Array<{ word: string; reason: string }>;
  attempts: number;
  model: string;
}

export interface BatchApiErrorPayload {
  ok: false;
  errorCode: string;
  message: string;
  rateLimited: boolean;
  attempts?: number;
}

export type BatchApiCallFn = (params: {
  importId: string;
  batchId: string;
  batchIndex: number;
  lesson: string;
  words: string[];
  signal?: AbortSignal;
}) => Promise<BatchApiSuccessPayload | BatchApiErrorPayload>;

export interface OrchestratorProgress {
  importId: string;
  status: ImportRecord['status'];
  currentBatch: number;
  totalBatches: number;
  totalWords: number;
  readyCount: number;
  needsReviewCount: number;
  failedCount: number;
  completedWords: number;
  message?: string;
  errorCode?: string;
}

export interface BatchPersistPayload {
  importRecord: ImportRecord;
  batch: ImportBatchRecord;
  vocabularyItems: VocabularyItem[];
  studyCards: StudyCardRecord[];
}

export interface RunImportBatchesOptions {
  importRecord: ImportRecord;
  batches: ImportBatchRecord[];
  existingVocabulary?: VocabularyItem[];
  callBatchApi: BatchApiCallFn;
  onBatchPersist: (payload: BatchPersistPayload) => Promise<void> | void;
  onProgress?: (progress: OrchestratorProgress) => void;
  signal?: AbortSignal;
}

export interface RunImportBatchesResult {
  importRecord: ImportRecord;
  batches: ImportBatchRecord[];
  vocabularyItems: VocabularyItem[];
  studyCards: StudyCardRecord[];
  failedWords: Array<{ word: string; reason: string }>;
  haltedByRateLimit: boolean;
  errorMessage: string | null;
  errorCode: string | null;
}

function summarizeCounts(
  batches: ImportBatchRecord[],
  vocabMap: Map<string, VocabularyItem>,
  failedWordsMap: Map<string, string>
) {
  let readyCount = 0;
  let needsReviewCount = 0;
  for (const item of vocabMap.values()) {
    if (item.status === 'ready') readyCount += 1;
    else if (item.status === 'needs_review') needsReviewCount += 1;
  }

  let completedBatches = 0;
  for (const b of batches) {
    if (b.status === 'completed' || b.status === 'needs_review') {
      completedBatches += 1;
    }
  }

  return {
    readyCount,
    needsReviewCount,
    failedCount: failedWordsMap.size,
    completedWords: readyCount + needsReviewCount,
    completedBatches,
  };
}

/**
 * Sequential batch runner (concurrency = 1) with strict idempotency:
 * - Never re-sends batches whose status is already 'completed'.
 * - Persists immediately after every batch.
 * - Immediately stops all remaining batches on rate limit (429 / quota) and saves 'rate_limited'.
 */
export async function runImportBatches({
  importRecord,
  batches,
  existingVocabulary = [],
  callBatchApi,
  onBatchPersist,
  onProgress,
  signal,
}: RunImportBatchesOptions): Promise<RunImportBatchesResult> {
  const orderedBatches: ImportBatchRecord[] = [...batches]
    .sort((a, b) => a.batchIndex - b.batchIndex)
    .map((b) => ({ ...b }));

  const vocabMap = new Map<string, VocabularyItem>();
  for (const v of existingVocabulary) {
    vocabMap.set(`${v.importId}::${v.lesson}::${v.word}`, v);
  }

  const studyCardMap = new Map<string, StudyCardRecord>();
  for (const v of vocabMap.values()) {
    if (v.status === 'ready') {
      for (const sc of generateStudyCardsForVocabulary(v)) {
        studyCardMap.set(sc.id, sc);
      }
    }
  }

  const failedWordsMap = new Map<string, string>();
  const inFlightBatchIds = new Set<string>();

  let currentImport: ImportRecord = {
    ...importRecord,
    status: 'processing',
    updatedAt: new Date().toISOString(),
  };

  let haltedByRateLimit = false;
  let errorMessage: string | null = null;
  let errorCode: string | null = null;

  for (let i = 0; i < orderedBatches.length; i++) {
    const batch = orderedBatches[i];

    // Idempotency: completed batches are NEVER sent to Gemini again
    if (batch.status === 'completed') {
      continue;
    }

    // Only process pending, failed, or rate_limited batches
    if (
      batch.status !== 'pending' &&
      batch.status !== 'failed' &&
      batch.status !== 'rate_limited'
    ) {
      continue;
    }

    if (signal?.aborted) {
      currentImport = {
        ...currentImport,
        status: 'pending',
        updatedAt: new Date().toISOString(),
      };
      break;
    }

    // Lock per batch_id so no parallel duplicate request can run for the same batch
    if (inFlightBatchIds.has(batch.id)) {
      continue;
    }
    inFlightBatchIds.add(batch.id);

    const preCounts = summarizeCounts(orderedBatches, vocabMap, failedWordsMap);
    onProgress?.({
      importId: currentImport.id,
      status: 'processing',
      currentBatch: batch.batchIndex + 1,
      totalBatches: orderedBatches.length,
      totalWords: currentImport.totalWords,
      readyCount: preCounts.readyCount,
      needsReviewCount: preCounts.needsReviewCount,
      failedCount: preCounts.failedCount,
      completedWords: preCounts.completedWords,
      message: 'Import qilinmoqda...',
    });

    try {
      const response = await callBatchApi({
        importId: currentImport.id,
        batchId: batch.id,
        batchIndex: batch.batchIndex,
        lesson: currentImport.lesson,
        words: batch.words,
        signal,
      });

      const nowIso = new Date().toISOString();

      if (!response.ok) {
        const isRateLimit = response.rateLimited;
        orderedBatches[i] = {
          ...batch,
          status: isRateLimit ? 'rate_limited' : 'failed',
          attempts: batch.attempts + (response.attempts || 1),
          lastError: response.message,
          nextRetryAt: isRateLimit ? new Date(Date.now() + 60_000).toISOString() : null,
          updatedAt: nowIso,
        };

        if (isRateLimit) {
          haltedByRateLimit = true;
          errorCode = response.errorCode;
          errorMessage = 'API limiti yetdi, keyinroq davom ettirish mumkin';
          currentImport = {
            ...currentImport,
            status: 'rate_limited',
            updatedAt: nowIso,
          };
          await onBatchPersist({
            importRecord: currentImport,
            batch: orderedBatches[i],
            vocabularyItems: [],
            studyCards: [],
          });
          break;
        }

        // Fatal config / auth / model / verification error stops remaining batches immediately
        if (
          response.errorCode === 'invalid_api_key' ||
          response.errorCode === 'free_tier_verification_required' ||
          response.errorCode === 'model_not_found' ||
          response.errorCode === 'billing_required' ||
          response.errorCode === 'missing_server_config'
        ) {
          errorCode = response.errorCode;
          errorMessage = response.message;
          currentImport = {
            ...currentImport,
            status: 'failed',
            updatedAt: nowIso,
          };
          await onBatchPersist({
            importRecord: currentImport,
            batch: orderedBatches[i],
            vocabularyItems: [],
            studyCards: [],
          });
          break;
        }

        // Non-fatal batch failure: record each word in failedWordsMap and persist so other batches can continue
        for (const w of batch.words) {
          failedWordsMap.set(w, response.message);
        }
        errorCode = response.errorCode;
        errorMessage = response.message;
        await onBatchPersist({
          importRecord: currentImport,
          batch: orderedBatches[i],
          vocabularyItems: [],
          studyCards: [],
        });

        const postErrCounts = summarizeCounts(orderedBatches, vocabMap, failedWordsMap);
        onProgress?.({
          importId: currentImport.id,
          status: 'processing',
          currentBatch: batch.batchIndex + 1,
          totalBatches: orderedBatches.length,
          totalWords: currentImport.totalWords,
          readyCount: postErrCounts.readyCount,
          needsReviewCount: postErrCounts.needsReviewCount,
          failedCount: postErrCounts.failedCount,
          completedWords: postErrCounts.completedWords,
          message: response.message,
          errorCode: response.errorCode,
        });
        continue;
      }

      // Batch succeeded (or partially succeeded with per-item failures)
      const batchVocab: VocabularyItem[] = [];
      const batchStudyCards: StudyCardRecord[] = [];

      for (const item of response.items) {
        const key = `${item.importId}::${item.lesson}::${item.word}`;
        vocabMap.set(key, item);
        batchVocab.push(item);
        failedWordsMap.delete(item.word);

        if (item.status === 'ready') {
          const cards = generateStudyCardsForVocabulary(item, nowIso);
          for (const sc of cards) {
            studyCardMap.set(sc.id, sc);
            batchStudyCards.push(sc);
          }
        }
      }

      for (const fw of response.failedWords) {
        failedWordsMap.set(fw.word, fw.reason);
      }

      const hasPartialErrors = response.failedWords.length > 0;
      const failedWordList = response.failedWords.map((fw) => fw.word);
      orderedBatches[i] = {
        ...batch,
        words: hasPartialErrors && response.items.length > 0 ? failedWordList : batch.words,
        status: hasPartialErrors ? 'failed' : 'completed',
        attempts: batch.attempts + response.attempts,
        lastError: hasPartialErrors
          ? `${response.failedWords.length} ta so‘z yaratilmadi`
          : '',
        nextRetryAt: null,
        updatedAt: nowIso,
      };

      const postCounts = summarizeCounts(orderedBatches, vocabMap, failedWordsMap);
      currentImport = {
        ...currentImport,
        completedWords: postCounts.completedWords,
        updatedAt: nowIso,
      };

      await onBatchPersist({
        importRecord: currentImport,
        batch: orderedBatches[i],
        vocabularyItems: batchVocab,
        studyCards: batchStudyCards,
      });

      onProgress?.({
        importId: currentImport.id,
        status: 'processing',
        currentBatch: batch.batchIndex + 1,
        totalBatches: orderedBatches.length,
        totalWords: currentImport.totalWords,
        readyCount: postCounts.readyCount,
        needsReviewCount: postCounts.needsReviewCount,
        failedCount: postCounts.failedCount,
        completedWords: postCounts.completedWords,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      const nowIso = new Date().toISOString();

      if (classified.code === 'cancelled') {
        currentImport = {
          ...currentImport,
          status: 'pending',
          updatedAt: nowIso,
        };
        errorCode = 'cancelled';
        errorMessage = classified.message;
        break;
      }

      const isSaveError = classified.code === 'supabase_save_error';
      orderedBatches[i] = {
        ...batch,
        status: classified.isRateLimit ? 'rate_limited' : 'failed',
        attempts: batch.attempts + 1,
        lastError: classified.message,
        updatedAt: nowIso,
      };

      errorCode = classified.code;
      errorMessage = classified.message;

      if (classified.isRateLimit) {
        haltedByRateLimit = true;
        currentImport = {
          ...currentImport,
          status: 'rate_limited',
          updatedAt: nowIso,
        };
        if (!isSaveError) {
          await Promise.resolve(
            onBatchPersist({
              importRecord: currentImport,
              batch: orderedBatches[i],
              vocabularyItems: [],
              studyCards: [],
            })
          ).catch(() => undefined);
        }
        break;
      }

      if (isSaveError) {
        currentImport = {
          ...currentImport,
          status: 'failed',
          updatedAt: nowIso,
        };
        break;
      }

      for (const w of batch.words) {
        failedWordsMap.set(w, classified.message);
      }

      await Promise.resolve(
        onBatchPersist({
          importRecord: currentImport,
          batch: orderedBatches[i],
          vocabularyItems: [],
          studyCards: [],
        })
      ).catch(() => undefined);
    } finally {
      inFlightBatchIds.delete(batch.id);
    }
  }

  const finalCounts = summarizeCounts(orderedBatches, vocabMap, failedWordsMap);

  if (!haltedByRateLimit && errorCode !== 'cancelled' && errorCode !== 'supabase_save_error') {
    const allCompleted = orderedBatches.every((b) => b.status === 'completed');
    const anyFailed = orderedBatches.some((b) => b.status === 'failed');
    const finalStatus: ImportRecord['status'] = allCompleted
      ? finalCounts.needsReviewCount > 0
        ? 'needs_review'
        : 'completed'
      : anyFailed
        ? 'failed'
        : 'pending';
    currentImport = {
      ...currentImport,
      completedWords: finalCounts.completedWords,
      status: finalStatus,
      updatedAt: new Date().toISOString(),
    };
  }

  onProgress?.({
    importId: currentImport.id,
    status: currentImport.status,
    currentBatch: finalCounts.completedBatches,
    totalBatches: orderedBatches.length,
    totalWords: currentImport.totalWords,
    readyCount: finalCounts.readyCount,
    needsReviewCount: finalCounts.needsReviewCount,
    failedCount: finalCounts.failedCount,
    completedWords: finalCounts.completedWords,
    message: errorMessage || undefined,
    errorCode: errorCode || undefined,
  });

  return {
    importRecord: currentImport,
    batches: orderedBatches,
    vocabularyItems: Array.from(vocabMap.values()),
    studyCards: Array.from(studyCardMap.values()),
    failedWords: Array.from(failedWordsMap.entries()).map(([word, reason]) => ({
      word,
      reason,
    })),
    haltedByRateLimit,
    errorMessage,
    errorCode,
  };
}
