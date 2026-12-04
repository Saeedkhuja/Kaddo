import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Layers,
  Leaf,
  Loader2,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  CancelledError,
  generateSingleCardWithGemini,
  requestVocabularyBatchFromServer,
} from '../lib/gemini';
import {
  BatchPersistPayload,
  OrchestratorProgress,
  runImportBatches,
} from '../lib/importOrchestrator';
import { ParsedVocabularyResult, parseVocabularyInput } from '../lib/parser';
import { instantiateStarterPack, STARTER_PACKS, StarterPack } from '../lib/starterPacks';
import {
  createUuid,
  encodeExamplesToStorage,
  loadActiveImportSessionSync,
  loadStudyCardsLocal,
  loadVocabularyLocal,
  saveActiveImportSessionLocal,
  saveStudyCardsLocal,
  saveVocabularyLocal,
} from '../lib/storage';
import {
  generateStudyCardsForVocabulary,
  vocabularyItemToSkillPathCard,
} from '../lib/studyCardGenerator';
import {
  fetchLatestCloudImportSession,
  upsertCloudImport,
  upsertCloudImportBatches,
  upsertCloudStudyCards,
  upsertCloudVocabulary,
} from '../lib/supabase';
import {
  Card,
  ExampleSentence,
  ImportBatchRecord,
  ImportRecord,
  StudyCardRecord,
  VocabularyItem,
} from '../types';
import { StudyCardsModal } from './StudyCardsModal';

interface AddWordsTabProps {
  existingCards: Card[];
  existingDecks: string[];
  user: User | null;
  onAddCards: (newCards: Card[]) => void;
  onGoStudy: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
  onOpenSettings: () => void;
}

type AddMode = 'ai' | 'manual' | 'packs';

export function AddWordsTab({
  existingCards,
  existingDecks,
  user,
  onAddCards,
  onGoStudy,
  onNotify,
  onOpenSettings,
}: AddWordsTabProps) {
  const [mode, setMode] = useState<AddMode>('ai');

  // Step 1-2: Raw input & Local Parser preview
  const [rawInput, setRawInput] = useState('');
  const [deckOverride, setDeckOverride] = useState('');
  const [parsedPreview, setParsedPreview] = useState<ParsedVocabularyResult | null>(null);

  // Step 4-7: Batch Import Session, Progress & Resume state
  const [activeSession, setActiveSession] = useState<{
    importRecord: ImportRecord;
    batches: ImportBatchRecord[];
  } | null>(() => {
    const local = loadActiveImportSessionSync();
    return local ? { importRecord: local.importRecord, batches: local.batches } : null;
  });
  const [vocabularyList, setVocabularyList] = useState<VocabularyItem[]>(() =>
    loadVocabularyLocal()
  );
  const [studyCardsList, setStudyCardsList] = useState<StudyCardRecord[]>(() =>
    loadStudyCardsLocal()
  );
  const [progress, setProgress] = useState<OrchestratorProgress | null>(() => {
    const local = loadActiveImportSessionSync();
    if (!local) return null;
    const vocab = loadVocabularyLocal().filter((v) => v.importId === local.importRecord.id);
    const readyCount = vocab.filter((v) => v.status === 'ready').length;
    const needsReviewCount = vocab.filter((v) => v.status === 'needs_review').length;
    const completedBatches = local.batches.filter((b) => b.status === 'completed').length;
    return {
      importId: local.importRecord.id,
      status: local.importRecord.status,
      currentBatch: completedBatches,
      totalBatches: local.batches.length,
      totalWords: local.importRecord.totalWords,
      readyCount,
      needsReviewCount,
      failedCount: local.failedWords?.length || 0,
      completedWords: readyCount + needsReviewCount,
    };
  });

  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [showStudyCardsPreview, setShowStudyCardsPreview] = useState(false);
  const [practicingStudyCards, setPracticingStudyCards] = useState(false);

  // Review edits for ambiguous ('needs_review') items
  const [reviewDrafts, setReviewDrafts] = useState<
    Record<string, { kana: string; meaningUz: string }>
  >({});

  // Double-click / concurrent execution guard
  const isStartingRef = useRef(false);
  const isImportingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Manual single card state
  const [kanji, setKanji] = useState('');
  const [reading, setReading] = useState('');
  const [meaning, setMeaning] = useState('');
  const [mnemonic, setMnemonic] = useState('');
  const [note, setNote] = useState('');
  const [exampleJa, setExampleJa] = useState('');
  const [exampleReading, setExampleReading] = useState('');
  const [exampleUz, setExampleUz] = useState('');
  const [singleDeck, setSingleDeck] = useState(() => existingDecks[0] || 'Asosiy');
  const [isSingleGenerating, setIsSingleGenerating] = useState(false);

  // Hydrate latest import session from Supabase (READ-ONLY — NEVER calls Gemini on mount!)
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void fetchLatestCloudImportSession(user).then((cloud) => {
      if (cancelled || !cloud) return;
      setActiveSession((prev) => {
        if (!prev || new Date(cloud.importRecord.updatedAt) >= new Date(prev.importRecord.updatedAt)) {
          saveActiveImportSessionLocal({
            importRecord: cloud.importRecord,
            batches: cloud.batches,
          });
          return { importRecord: cloud.importRecord, batches: cloud.batches };
        }
        return prev;
      });
      if (cloud.vocabulary.length > 0) {
        setVocabularyList((prev) => {
          const map = new Map(prev.map((v) => [`${v.importId}::${v.lesson}::${v.word}`, v]));
          for (const v of cloud.vocabulary) {
            map.set(`${v.importId}::${v.lesson}::${v.word}`, v);
          }
          const merged = Array.from(map.values());
          saveVocabularyLocal(merged);
          return merged;
        });
      }
      if (cloud.studyCards.length > 0) {
        setStudyCardsList((prev) => {
          const map = new Map(prev.map((s) => [s.id, s]));
          for (const sc of cloud.studyCards) {
            map.set(sc.id, sc);
          }
          const merged = Array.from(map.values());
          saveStudyCardsLocal(merged);
          return merged;
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Step 2: Local Parser (NEVER calls Gemini)
  const handleParseWords = () => {
    if (!rawInput.trim()) {
      onNotify('error', 'Avval yaponcha so‘zlar matnini joylashtiring.');
      return;
    }
    const parsed = parseVocabularyInput(rawInput);
    if (parsed.words.length === 0) {
      onNotify('error', 'Matndan birorta ham yaponcha so‘z ajratib bo‘lmadi.');
      return;
    }
    setParsedPreview(parsed);
    setImportError(null);
    onNotify(
      'info',
      `${parsed.words.length} ta so‘z, ${parsed.batches.length} ta batch ajratildi (Dars: ${parsed.lesson}).`
    );
  };

  // Persist after each batch (local + Supabase + Skill Path bridge)
  const persistBatchOutput = async (
    payload: BatchPersistPayload,
    customDeckName?: string
  ): Promise<void> => {
    // 1. Update local vocabulary & study_cards immediately
    if (payload.vocabularyItems.length > 0) {
      setVocabularyList((prev) => {
        const map = new Map(prev.map((v) => [`${v.importId}::${v.lesson}::${v.word}`, v]));
        for (const item of payload.vocabularyItems) {
          map.set(`${item.importId}::${item.lesson}::${item.word}`, item);
        }
        const next = Array.from(map.values());
        saveVocabularyLocal(next);
        return next;
      });
    }

    if (payload.studyCards.length > 0) {
      setStudyCardsList((prev) => {
        const map = new Map(prev.map((s) => [s.id, s]));
        for (const sc of payload.studyCards) {
          map.set(sc.id, sc);
        }
        const next = Array.from(map.values());
        saveStudyCardsLocal(next);
        return next;
      });
    }

    // 2. Update active import session batches locally
    setActiveSession((prev) => {
      const updatedBatches = (prev?.batches || []).map((b) =>
        b.id === payload.batch.id ? payload.batch : b
      );
      if (!updatedBatches.some((b) => b.id === payload.batch.id)) {
        updatedBatches.push(payload.batch);
      }
      const nextSession = {
        importRecord: payload.importRecord,
        batches: updatedBatches,
      };
      saveActiveImportSessionLocal(nextSession);
      return nextSession;
    });

    // 3. Bridge confirmed ('ready') items into Skill Path & Dictionary immediately
    const readySkillCards = payload.vocabularyItems
      .filter((v) => v.status === 'ready')
      .map((v) => vocabularyItemToSkillPathCard(v, customDeckName));
    if (readySkillCards.length > 0) {
      onAddCards(readySkillCards);
    }

    // 4. Persist immediately to Supabase when authenticated
    if (user) {
      await upsertCloudImport(user, payload.importRecord);
      await upsertCloudImportBatches(user, [payload.batch]);
      if (payload.vocabularyItems.length > 0) {
        await upsertCloudVocabulary(user, payload.vocabularyItems);
      }
      if (payload.studyCards.length > 0) {
        await upsertCloudStudyCards(user, payload.studyCards);
      }
    }
  };

  const executeImportRun = async (
    importRecord: ImportRecord,
    batches: ImportBatchRecord[],
    customDeckName?: string
  ) => {
    if (isImportingRef.current) return; // Hard double-click guard
    isImportingRef.current = true;
    setIsImporting(true);
    setImportError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const existingForImport = vocabularyList.filter((v) => v.importId === importRecord.id);

      const result = await runImportBatches({
        importRecord,
        batches,
        existingVocabulary: existingForImport,
        signal: controller.signal,
        callBatchApi: (p) =>
          requestVocabularyBatchFromServer({
            importId: p.importId,
            batchId: p.batchId,
            batchIndex: p.batchIndex,
            lesson: p.lesson,
            words: p.words,
            persistOnServer: false,
            signal: p.signal,
          }),
        onBatchPersist: (payload) => persistBatchOutput(payload, customDeckName),
        onProgress: (prog) => setProgress(prog),
      });

      const finalSession = {
        importRecord: result.importRecord,
        batches: result.batches,
        failedWords: result.failedWords,
      };
      setActiveSession({ importRecord: result.importRecord, batches: result.batches });
      saveActiveImportSessionLocal(finalSession);

      if (user) {
        await upsertCloudImport(user, result.importRecord).catch(() => undefined);
      }

      if (result.haltedByRateLimit) {
        const msg = 'API limiti yetdi, keyinroq davom ettirish mumkin';
        setImportError(msg);
        onNotify('error', msg);
      } else if (result.errorMessage && result.errorCode !== 'cancelled') {
        setImportError(result.errorMessage);
        onNotify('error', result.errorMessage);
      } else if (result.errorCode === 'cancelled') {
        onNotify('info', 'Import to‘xtatildi. Tugagan batchlar saqlandi.');
      } else {
        const readyN = result.vocabularyItems.filter((v) => v.status === 'ready').length;
        const revN = result.vocabularyItems.filter((v) => v.status === 'needs_review').length;
        onNotify(
          'success',
          `${readyN} ta so‘z va ${result.studyCards.length} ta study card tayyor!${
            revN > 0 ? ` (${revN} ta tekshirish kerak)` : ''
          }`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import jarayonida xatolik yuz berdi.';
      setImportError(msg);
      onNotify(err instanceof CancelledError ? 'info' : 'error', msg);
    } finally {
      abortControllerRef.current = null;
      isImportingRef.current = false;
      setIsImporting(false);
    }
  };

  // Step 4: Start Import Button (only runs on user click!)
  const handleStartImport = async () => {
    if (isStartingRef.current || isImportingRef.current || isImporting) return;

    const parsed = parsedPreview || parseVocabularyInput(rawInput);
    if (parsed.words.length === 0) {
      onNotify('error', 'Kamida bitta yaponcha so‘z kiriting.');
      return;
    }

    isStartingRef.current = true;
    setIsImporting(true);
    setParsedPreview(parsed);

    const nowIso = new Date().toISOString();
    const importId = createUuid();
    const newImportRecord: ImportRecord = {
      id: importId,
      lesson: parsed.lesson,
      rawText: rawInput,
      totalWords: parsed.words.length,
      completedWords: 0,
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const newBatches: ImportBatchRecord[] = parsed.batches.map((words, idx) => ({
      id: createUuid(),
      importId,
      batchIndex: idx,
      words,
      status: 'pending',
      attempts: 0,
      lastError: '',
      nextRetryAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    setActiveSession({ importRecord: newImportRecord, batches: newBatches });
    saveActiveImportSessionLocal({ importRecord: newImportRecord, batches: newBatches });
    setProgress({
      importId,
      status: 'pending',
      currentBatch: 0,
      totalBatches: newBatches.length,
      totalWords: parsed.words.length,
      readyCount: 0,
      needsReviewCount: 0,
      failedCount: 0,
      completedWords: 0,
      message: 'Import qilinmoqda...',
    });

    try {
      if (user) {
        await upsertCloudImport(user, newImportRecord);
        await upsertCloudImportBatches(user, newBatches);
      }
      await executeImportRun(newImportRecord, newBatches, deckOverride.trim() || undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Supabase saqlash xatosi';
      setImportError(msg);
      onNotify('error', msg);
      setIsImporting(false);
    } finally {
      isStartingRef.current = false;
    }
  };

  // Step 7: Resume ONLY pending, failed, or rate_limited batches (NEVER completed batches!)
  const handleResumeImport = async () => {
    if (!activeSession || isImportingRef.current || isImporting) return;
    await executeImportRun(
      activeSession.importRecord,
      activeSession.batches,
      deckOverride.trim() || undefined
    );
  };

  // Approve ambiguous ('needs_review') item and generate its 6 local study cards
  const handleApproveReviewItem = async (item: VocabularyItem) => {
    const draft = reviewDrafts[item.id];
    const nowIso = new Date().toISOString();
    const confirmed: VocabularyItem = {
      ...item,
      kana: (draft?.kana ?? item.kana).trim(),
      meaningUz: (draft?.meaningUz ?? item.meaningUz).trim(),
      status: 'ready',
      confidence: Math.max(item.confidence, 0.9),
      updatedAt: nowIso,
    };

    const newStudyCards = generateStudyCardsForVocabulary(confirmed, nowIso);

    setVocabularyList((prev) => {
      const next = prev.map((v) => (v.id === confirmed.id ? confirmed : v));
      saveVocabularyLocal(next);
      return next;
    });
    setStudyCardsList((prev) => {
      const map = new Map(prev.map((s) => [s.id, s]));
      for (const sc of newStudyCards) map.set(sc.id, sc);
      const next = Array.from(map.values());
      saveStudyCardsLocal(next);
      return next;
    });

    onAddCards([vocabularyItemToSkillPathCard(confirmed, deckOverride.trim() || undefined)]);

    if (user) {
      try {
        await upsertCloudVocabulary(user, [confirmed]);
        await upsertCloudStudyCards(user, newStudyCards);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Supabase saqlash xatosi');
        return;
      }
    }
    onNotify('success', `«${confirmed.word}» tasdiqlandi va 6 ta karta yaratildi!`);
  };

  // Manual single card handlers
  const handleAiFillSingle = async () => {
    if (!kanji.trim()) {
      onNotify('error', 'Avval Kanji yoki yaponcha so‘zni kiriting.');
      return;
    }
    setIsSingleGenerating(true);
    try {
      const data = await generateSingleCardWithGemini(kanji.trim(), singleDeck);
      setKanji(data.kanji || kanji.trim());
      setReading(data.reading);
      setMeaning(data.meaning);
      setMnemonic(data.mnemonic);
      setNote(data.note);
      if (data.examples[0]) {
        setExampleJa(data.examples[0].ja);
        setExampleReading(data.examples[0].reading);
        setExampleUz(data.examples[0].uz);
      }
      onNotify('success', 'Server AI barcha maydonlarni to‘ldirdi!');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Server AI xatosi.');
    } finally {
      setIsSingleGenerating(false);
    }
  };

  const handleSingleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kanji.trim() || !meaning.trim()) {
      onNotify('error', 'Kanji va O‘zbekcha ma’nosi majburiy.');
      return;
    }

    const examples: ExampleSentence[] = exampleJa.trim()
      ? [{ ja: exampleJa.trim(), reading: exampleReading.trim(), uz: exampleUz.trim() }]
      : [];
    const now = new Date().toISOString();
    const card: Card = {
      id: createUuid(),
      kanji: kanji.trim(),
      reading: reading.trim(),
      meaning: meaning.trim(),
      mnemonic: mnemonic.trim(),
      note: note.trim(),
      examples,
      compounds: encodeExamplesToStorage(examples),
      deck: singleDeck.trim() || 'Umumiy',
      status: 'new',
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
      lapses: 0,
      nextReview: now,
      lastReviewed: null,
      createdAt: now,
      updatedAt: now,
    };

    onAddCards([card]);
    onNotify('success', `«${card.kanji}» lug‘atga qo‘shildi!`);
    setKanji('');
    setReading('');
    setMeaning('');
    setMnemonic('');
    setNote('');
    setExampleJa('');
    setExampleReading('');
    setExampleUz('');
  };

  const handleAddStarterPack = (pack: StarterPack) => {
    const existingSet = new Set(existingCards.map((c) => c.kanji.trim()));
    const fresh = instantiateStarterPack(pack).filter((c) => !existingSet.has(c.kanji.trim()));
    if (fresh.length === 0) {
      onNotify('info', `«${pack.title}» to‘plamidagi barcha so‘zlar allaqachon lug‘atda bor.`);
      return;
    }
    onAddCards(fresh);
    onNotify('success', `«${pack.title}» — ${fresh.length} ta so‘z qo‘shildi!`);
  };

  const activeVocabForSession = useMemo(() => {
    if (!activeSession) return [];
    return vocabularyList.filter((v) => v.importId === activeSession.importRecord.id);
  }, [activeSession, vocabularyList]);

  const activeStudyCardsForSession = useMemo(() => {
    const vocabIds = new Set(activeVocabForSession.map((v) => v.id));
    return studyCardsList.filter((sc) => vocabIds.has(sc.vocabularyId));
  }, [activeVocabForSession, studyCardsList]);

  const needsReviewItems = useMemo(
    () => activeVocabForSession.filter((v) => v.status === 'needs_review'),
    [activeVocabForSession]
  );

  const incompleteBatchesCount = useMemo(() => {
    if (!activeSession) return 0;
    return activeSession.batches.filter(
      (b) => b.status === 'pending' || b.status === 'failed' || b.status === 'rate_limited'
    ).length;
  }, [activeSession]);

  return (
    <div className="space-y-4 animate-pop-in">
      {/* 3-Mode Segmented Control */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] max-w-lg mx-auto">
        <button
          type="button"
          onClick={() => setMode('ai')}
          className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'ai'
              ? 'bg-[#FFFDF9] dark:bg-[#1E2723] text-[#1E241E] dark:text-[#EDF1EC] shadow-sm'
              : 'text-[#5E675D] dark:text-[#95A399]'
          }`}
        >
          <Sparkles className={`w-3.5 h-3.5 ${mode === 'ai' ? 'text-[#2F6F4E] dark:text-[#52B788]' : ''}`} />
          <span>Batch Import</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('manual')}
          className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'manual'
              ? 'bg-[#FFFDF9] dark:bg-[#1E2723] text-[#1E241E] dark:text-[#EDF1EC] shadow-sm'
              : 'text-[#5E675D] dark:text-[#95A399]'
          }`}
        >
          <PenLine className={`w-3.5 h-3.5 ${mode === 'manual' ? 'text-[#2F6F4E] dark:text-[#52B788]' : ''}`} />
          <span>Qo‘lda</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('packs')}
          className={`py-2 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'packs'
              ? 'bg-[#FFFDF9] dark:bg-[#1E2723] text-[#1E241E] dark:text-[#EDF1EC] shadow-sm'
              : 'text-[#5E675D] dark:text-[#95A399]'
          }`}
        >
          <Leaf className={`w-3.5 h-3.5 ${mode === 'packs' ? 'text-[#2F6F4E] dark:text-[#52B788]' : ''}`} />
          <span>Tayyor to‘plam</span>
        </button>
      </div>

      {/* MODE 1: SAFE SEQUENTIAL BATCH IMPORT */}
      {mode === 'ai' && (
        <div className="space-y-4">
          <div className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  So‘zlarni Import Qilish (10 tadan Batch)
                </h2>
                <p className="text-xs text-[#5E675D] dark:text-[#95A399] mt-0.5">
                  Matnni joylashtiring → mahalliy parser bilan tozalang → server orqali ketma-ket (concurrency = 1) kartalar yarating.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-2.5 py-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-semibold text-[#5E675D] dark:text-[#95A399] hover:text-[#2F6F4E] shrink-0"
              >
                Server AI holati
              </button>
            </div>

            {/* 1. Textarea */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#5E675D] dark:text-[#95A399]">
                Yaponcha dars matni (Header va tinish belgilari avtomatik tozalanadi)
              </label>
              <textarea
                rows={6}
                value={rawInput}
                disabled={isImporting}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setParsedPreview(null);
                }}
                placeholder={
                  '第一1課の言葉提出:\n\n完了, 手続き, 返却, 貸し出し, 発行,\n報告、報告書, 追いかける、来店, ポスト, 誠に。'
                }
                className="w-full px-4 py-3 rounded-2xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/[0.1] font-jp text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788] disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#5E675D] dark:text-[#95A399] mb-1">
                  Bo‘lim nomi (Ixtiyoriy — bo‘sh qolsa Dars raqami olinadi)
                </label>
                <input
                  list="deck-suggestions"
                  value={deckOverride}
                  disabled={isImporting}
                  onChange={(e) => setDeckOverride(e.target.value)}
                  placeholder="Masalan: 1-dars"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none"
                />
              </div>

              {/* 2. "So‘zlarni ajratish" Button (Local JS Parser only) */}
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={handleParseWords}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#EDE9DF] dark:bg-[#1E2723] hover:bg-[#E2DDD0] dark:hover:bg-[#26332D] disabled:opacity-50 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Scissors className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                  So‘zlarni ajratish
                </button>
              </div>
            </div>

            {/* 3. Parser Preview */}
            {parsedPreview && (
              <div className="animate-pop-in p-4 rounded-2xl bg-[#EDE9DF]/65 dark:bg-[#101613] border border-black/[0.06] dark:border-white/[0.08] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded-full bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-xs font-bold">
                      Dars (Lesson): {parsedPreview.lesson}
                    </span>
                    <span className="text-xs font-semibold tabular-nums">
                      {parsedPreview.words.length} ta noyob so‘z → {parsedPreview.batches.length} ta batch (10 tadan)
                    </span>
                  </div>
                  {parsedPreview.duplicateCount > 0 && (
                    <span className="text-xs font-semibold text-[#C87A2B] dark:text-[#E0A458]">
                      {parsedPreview.duplicateCount} ta takroriy olib tashlandi
                    </span>
                  )}
                </div>

                {parsedPreview.headerRemoved && (
                  <div className="text-[11px] text-[#5E675D] dark:text-[#95A399]">
                    Tozalangan header: <span className="font-jp font-semibold">{parsedPreview.headerRemoved}</span>
                  </div>
                )}

                {parsedPreview.duplicates.length > 0 && (
                  <div className="text-[11px] text-[#925413] dark:text-[#E0A458]">
                    Takroriy so‘zlar:{' '}
                    {parsedPreview.duplicates.map((d) => `${d.word} (${d.count}x)`).join(', ')}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pt-1">
                  {parsedPreview.words.map((word, idx) => (
                    <span
                      key={`${word}-${idx}`}
                      className="px-2.5 py-1 rounded-lg bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] font-jp text-xs font-medium"
                    >
                      <span className="opacity-45 mr-1 tabular-nums">{idx + 1}.</span>
                      {word}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* 4. Start / Stop Buttons (Strict double-click lock) */}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isImporting || (!rawInput.trim() && !parsedPreview)}
                onClick={() => void handleStartImport()}
                className="flex-1 py-3 px-4 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] disabled:opacity-50 disabled:cursor-not-allowed text-white dark:text-[#0E1311] font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Import qilinmoqda...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Card yaratishni boshlash
                  </>
                )}
              </button>

              {isImporting && (
                <button
                  type="button"
                  onClick={() => abortControllerRef.current?.abort()}
                  className="px-4 py-3 rounded-xl bg-[#c93b32] hover:bg-[#b23028] text-white font-bold text-xs inline-flex items-center gap-1.5 shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  To‘xtatish
                </button>
              )}
            </div>
          </div>

          {/* 5. Batch Progress & Idempotent Resume Card */}
          {activeSession && progress && (
            <div className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] p-4 sm:p-5 space-y-3.5 animate-pop-in">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold flex items-center gap-2">
                    {isImporting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-[#2F6F4E] dark:text-[#52B788]" />
                        <span>Import qilinmoqda...</span>
                      </>
                    ) : activeSession.importRecord.status === 'completed' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                        <span>Import yakunlandi</span>
                      </>
                    ) : activeSession.importRecord.status === 'rate_limited' ? (
                      <>
                        <AlertTriangle className="w-4 h-4 text-[#C87A2B] dark:text-[#E0A458]" />
                        <span>API limiti yetdi, keyinroq davom ettirish mumkin</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-4 h-4 text-[#C87A2B] dark:text-[#E0A458]" />
                        <span>Dars: {activeSession.importRecord.lesson} (Davom ettirish mumkin)</span>
                      </>
                    )}
                  </div>
                  <div className="text-xs text-[#5E675D] dark:text-[#95A399] tabular-nums space-x-3">
                    <span>
                      Batch {progress.currentBatch} / {progress.totalBatches}
                    </span>
                    <span>•</span>
                    <span>
                      {progress.readyCount} / {progress.totalWords} so‘z tayyor
                    </span>
                    <span>•</span>
                    <span className="text-[#C87A2B] dark:text-[#E0A458] font-semibold">
                      {progress.needsReviewCount} ta tekshirish kerak
                    </span>
                    <span>•</span>
                    <span className="text-[#c93b32] dark:text-[#ff7a70] font-semibold">
                      {progress.failedCount} ta xato
                    </span>
                  </div>
                </div>

                {incompleteBatchesCount > 0 && !isImporting && (
                  <button
                    type="button"
                    onClick={() => void handleResumeImport()}
                    className="px-4 py-2 rounded-xl bg-[#C87A2B] hover:bg-[#B26A22] dark:bg-[#E0A458] text-white dark:text-[#0E1311] font-bold text-xs inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Davom ettirish ({incompleteBatchesCount} batch)
                  </button>
                )}
              </div>

              <div className="w-full h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#2F6F4E] to-[#52B788] transition-all duration-300 rounded-full"
                  style={{
                    width: `${
                      progress.totalWords > 0
                        ? Math.max(
                            4,
                            Math.round((progress.completedWords / progress.totalWords) * 100)
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>

              {/* Per-batch status pills */}
              <div className="flex flex-wrap gap-1.5">
                {activeSession.batches.map((b) => {
                  const style =
                    b.status === 'completed'
                      ? 'bg-[#2F6F4E]/15 dark:bg-[#52B788]/18 text-[#23543A] dark:text-[#52B788] border-[#2F6F4E]/30'
                      : b.status === 'rate_limited'
                        ? 'bg-[#C87A2B]/15 text-[#925413] dark:text-[#E0A458] border-[#C87A2B]/35'
                        : b.status === 'failed'
                          ? 'bg-[#c93b32]/14 text-[#a1261e] dark:text-[#ff7a70] border-[#c93b32]/35'
                          : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#5E675D] dark:text-[#95A399] border-transparent';

                  return (
                    <span
                      key={b.id}
                      title={b.lastError || b.status}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold tabular-nums ${style}`}
                    >
                      B{b.batchIndex + 1} ({b.words.length}) • {b.status}
                    </span>
                  );
                })}
              </div>

              {importError && (
                <div className="p-3 rounded-2xl bg-[#c93b32]/10 border border-[#c93b32]/25 flex items-start gap-2 text-xs text-[#a1261e] dark:text-[#ff7a70]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1 flex-1">
                    <div className="font-semibold">{importError}</div>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="underline font-bold"
                    >
                      Server AI konfiguratsiyasini tekshirish
                    </button>
                  </div>
                </div>
              )}

              {activeStudyCardsForSession.length > 0 && (
                <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowStudyCardsPreview((s) => !s)}
                    className="text-xs font-semibold text-[#2F6F4E] dark:text-[#52B788] inline-flex items-center gap-1"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        showStudyCardsPreview ? 'rotate-180' : ''
                      }`}
                    />
                    Lokal yaratilgan {activeStudyCardsForSession.length} ta Study Cards (6 xil format)
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPracticingStudyCards(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#EDE9DF] dark:bg-[#1E2723] hover:bg-[#E2DDD0] dark:hover:bg-[#26332D] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
                      6 xil karta mashqi
                    </button>
                    <button
                      type="button"
                      onClick={onGoStudy}
                      className="px-3.5 py-1.5 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-xs font-bold inline-flex items-center gap-1"
                    >
                      Yo‘lga o‘tish
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {showStudyCardsPreview && activeStudyCardsForSession.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pt-1">
                  {activeStudyCardsForSession.slice(0, 12).map((sc) => (
                    <div
                      key={sc.id}
                      className="p-2.5 rounded-xl bg-[#EDE9DF]/65 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.07] text-xs space-y-1"
                    >
                      <div className="font-bold text-[10px] uppercase tracking-wider text-[#2F6F4E] dark:text-[#52B788]">
                        {String(sc.frontJson.promptLabel || sc.cardType)}
                      </div>
                      <div className="font-jp font-semibold">
                        {String(
                          sc.frontJson.word ||
                            sc.frontJson.clozeJapanese ||
                            sc.frontJson.kana ||
                            ''
                        )}
                      </div>
                      <div className="text-[#5E675D] dark:text-[#95A399]">
                        Javob:{' '}
                        {String(
                          sc.backJson.meaningUz ||
                            sc.backJson.missingWord ||
                            sc.backJson.word ||
                            sc.backJson.associationUz ||
                            ''
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Needs Review Items Panel */}
          {needsReviewItems.length > 0 && (
            <div className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-[#C87A2B]/35 p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#925413] dark:text-[#E0A458]">
                <AlertTriangle className="w-4 h-4" />
                Tekshirish kerak bo‘lgan so‘zlar ({needsReviewItems.length})
              </div>
              <div className="space-y-2.5">
                {needsReviewItems.map((item) => {
                  const draft = reviewDrafts[item.id] || {
                    kana: item.kana,
                    meaningUz: item.meaningUz,
                  };
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl bg-[#EDE9DF]/65 dark:bg-[#101613] border border-black/[0.06] dark:border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-jp text-lg font-bold">{item.word}</span>
                        <span className="text-[11px] font-semibold tabular-nums text-[#C87A2B] dark:text-[#E0A458]">
                          Ishonchlilik: {Math.round(item.confidence * 100)}%
                        </span>
                      </div>
                      {item.note && (
                        <p className="text-xs text-[#925413] dark:text-[#E0A458]">{item.note}</p>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          value={draft.kana}
                          onChange={(e) =>
                            setReviewDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, kana: e.target.value },
                            }))
                          }
                          placeholder="Kana o‘qilishi..."
                          className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/10 font-jp text-xs"
                        />
                        <input
                          value={draft.meaningUz}
                          onChange={(e) =>
                            setReviewDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, meaningUz: e.target.value },
                            }))
                          }
                          placeholder="O‘zbekcha ma’no..."
                          className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/10 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleApproveReviewItem(item)}
                        className="px-3 py-1.5 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Tasdiqlash & 6 ta karta yaratish
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: MANUAL SINGLE WORD CREATOR */}
      {mode === 'manual' && (
        <form
          onSubmit={handleSingleSave}
          className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight">Qo‘lda karta qo‘shish</h2>
              <p className="text-xs text-[#5E675D] dark:text-[#95A399]">
                Kanji kiritib, Server AI bilan avtomatik to‘ldirishingiz mumkin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleAiFillSingle()}
              disabled={isSingleGenerating}
              className="px-3 py-1.5 rounded-xl bg-[#2F6F4E]/14 dark:bg-[#52B788]/16 text-[#2F6F4E] dark:text-[#52B788] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              {isSingleGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              AI to‘ldirish
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                Kanji / So‘z *
              </label>
              <input
                value={kanji}
                onChange={(e) => setKanji(e.target.value)}
                required
                placeholder="Masalan: 桜"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 font-jp text-lg font-bold focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                Hiragana / Katakana
              </label>
              <input
                value={reading}
                onChange={(e) => setReading(e.target.value)}
                placeholder="さくら"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 font-jp text-base focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                O‘zbekcha ma’nosi *
              </label>
              <input
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
                required
                placeholder="sakura, olcha guli"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                Bo‘lim (Deck)
              </label>
              <input
                list="deck-suggestions"
                value={singleDeck}
                onChange={(e) => setSingleDeck(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none"
              />
            </div>
          </div>

          <textarea
            rows={2}
            value={mnemonic}
            onChange={(e) => setMnemonic(e.target.value)}
            placeholder="Mnemonika (eslab qolish hikoyasi)..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none"
          />

          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="So‘z turkumi yoki izoh..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none"
          />

          <div className="p-3.5 rounded-2xl bg-[#EDE9DF]/65 dark:bg-[#101613] border border-black/[0.06] dark:border-white/[0.08] space-y-2">
            <div className="text-xs font-semibold text-[#2F6F4E] dark:text-[#52B788]">
              Tabiiy gap (Ixtiyoriy)
            </div>
            <input
              value={exampleJa}
              onChange={(e) => setExampleJa(e.target.value)}
              placeholder="Yaponcha gap..."
              className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/10 font-jp text-sm focus:outline-none"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={exampleReading}
                onChange={(e) => setExampleReading(e.target.value)}
                placeholder="Gapning kana o‘qilishi..."
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/10 font-jp text-xs focus:outline-none"
              />
              <input
                value={exampleUz}
                onChange={(e) => setExampleUz(e.target.value)}
                placeholder="O‘zbekcha tarjimasi..."
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/10 text-xs focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 px-4 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-sm inline-flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Kartani saqlash
          </button>
        </form>
      )}

      {/* MODE 3: CURATED STARTER PACKS */}
      {mode === 'packs' && (
        <div className="space-y-3">
          <div className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] p-5">
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              Tayyor Zen To‘plamlari (Oflayn)
            </h2>
            <p className="text-xs text-[#5E675D] dark:text-[#95A399] mt-0.5">
              Server API ulamasdan ham darhol sinab ko‘rish uchun tayyor to‘plamlar.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STARTER_PACKS.map((pack) => (
              <div
                key={pack.id}
                className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] text-[11px] font-bold">
                      {pack.deckName} • {pack.items.length} ta
                    </span>
                    <span className="font-jp text-2xl font-black text-[#2F6F4E] dark:text-[#52B788]">
                      {pack.badgeKanji}
                    </span>
                  </div>
                  <h3 className="font-bold text-base">{pack.title}</h3>
                  <p className="text-xs text-[#5E675D] dark:text-[#95A399] leading-relaxed">
                    {pack.subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddStarterPack(pack)}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-xs inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  To‘plamni qo‘shish
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <datalist id="deck-suggestions">
        {existingDecks.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>

      {practicingStudyCards && (
        <StudyCardsModal
          studyCards={activeStudyCardsForSession}
          onClose={() => setPracticingStudyCards(false)}
        />
      )}
    </div>
  );
}
