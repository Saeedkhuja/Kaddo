import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Leaf,
  Loader2,
  PenLine,
  Plus,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  CancelledError,
  generateCardsBatchWithGemini,
  generateSingleCardWithGemini,
} from '../lib/gemini';
import { instantiateStarterPack, STARTER_PACKS, StarterPack } from '../lib/starterPacks';
import { createUuid, encodeExamplesToStorage } from '../lib/storage';
import { Card, ExampleSentence, UserSettings } from '../types';
import { CopyButton } from './CopyButton';

interface AddWordsTabProps {
  existingCards: Card[];
  existingDecks: string[];
  settings: UserSettings;
  onAddCards: (newCards: Card[]) => void;
  onModelResolved: (model: string) => void;
  onGoStudy: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
  onOpenSettings: () => void;
}

type AddMode = 'ai' | 'manual' | 'packs';

export function AddWordsTab({
  existingCards,
  existingDecks,
  settings,
  onAddCards,
  onModelResolved,
  onGoStudy,
  onNotify,
  onOpenSettings,
}: AddWordsTabProps) {
  const [mode, setMode] = useState<AddMode>('ai');
  const [lastAddedCount, setLastAddedCount] = useState(0);

  // Batch AI state
  const [batchInput, setBatchInput] = useState('');
  const [batchDeck, setBatchDeck] = useState(() => existingDecks[0] || 'Asosiy');
  const batchDeckDirtyRef = useRef(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [statusNotice, setStatusNotice] = useState('');
  const [recentAdded, setRecentAdded] = useState<Card[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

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
  const singleDeckDirtyRef = useRef(false);
  const [isSingleGenerating, setIsSingleGenerating] = useState(false);

  useEffect(() => {
    if (existingDecks.length > 0) {
      if (!batchDeckDirtyRef.current && batchDeck === 'Asosiy') {
        setBatchDeck(existingDecks[0]);
      }
      if (!singleDeckDirtyRef.current && singleDeck === 'Asosiy') {
        setSingleDeck(existingDecks[0]);
      }
    }
  }, [existingDecks, batchDeck, singleDeck]);

  const extractLookupKey = (raw: string) =>
    raw
      .replace(/[（(][^()（）]*[)）]/g, '')
      .split(/\s*[|\-—:]\s*/)[0]
      .replace(/\s+/g, '')
      .trim();

  const parsedStats = useMemo(() => {
    const parsedWords = batchInput
      .split(/[\n,、;；\t]+/)
      .flatMap((segment) => {
        const cleaned = segment.replace(/^\d+[.)\-•\s]+/, '').trim();
        if (!cleaned) return [];
        if (/[()（）|\-—:]/.test(cleaned)) return [cleaned];
        return cleaned.split(/\s+/).filter(Boolean);
      });

    const unique = Array.from(new Set(parsedWords));
    const existingSet = new Set(existingCards.map((c) => extractLookupKey(c.kanji)));
    const fresh = skipDuplicates
      ? unique.filter((w) => !existingSet.has(extractLookupKey(w)))
      : unique;
    return {
      totalInput: unique.length,
      freshWords: fresh,
      duplicateCount: unique.length - fresh.length,
    };
  }, [batchInput, existingCards, skipDuplicates]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const makeCard = (
    data: {
      kanji: string;
      reading: string;
      meaning: string;
      mnemonic: string;
      note: string;
      examples: ExampleSentence[];
    },
    deckName: string
  ): Card => {
    const now = new Date().toISOString();
    return {
      id: createUuid(),
      kanji: data.kanji,
      reading: data.reading,
      meaning: data.meaning,
      mnemonic: data.mnemonic,
      note: data.note,
      examples: data.examples,
      compounds: encodeExamplesToStorage(data.examples),
      deck: deckName.trim() || 'Umumiy',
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
  };

  const handleBatchGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Gemini API kaliti kiritilmagan! Avval Sozlamalarda kiriting.');
      onOpenSettings();
      return;
    }

    const { totalInput, freshWords, duplicateCount } = parsedStats;
    if (totalInput === 0) {
      onNotify('error', 'Kamida bitta yaponcha so‘z kiriting.');
      return;
    }
    if (freshWords.length === 0) {
      onNotify('info', `Kiritilgan ${totalInput} ta so‘zning barchasi lug‘atingizda bor.`);
      return;
    }
    if (duplicateCount > 0) {
      onNotify('info', `${duplicateCount} ta takroriy so‘z o‘tkazib yuborildi.`);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setLastAddedCount(0);
    setBatchError(null);
    setStatusNotice('');
    setRecentAdded([]);
    setIsBatchRunning(true);
    setBatchProgress({ done: 0, total: freshWords.length });

    const CHUNK_SIZE = 6;
    let totalSaved = 0;
    let completedWordsCount = 0;
    const failedWords: string[] = [];

    const runChunkWithSplit = async (wordsChunk: string[]): Promise<void> => {
      if (wordsChunk.length === 0) return;
      if (controller.signal.aborted) {
        throw new CancelledError();
      }
      try {
        await generateCardsBatchWithGemini(
          wordsChunk,
          settings.geminiApiKey,
          settings.geminiModel,
          (receivedItems) => {
            const newCards = receivedItems.map((item) => makeCard(item, batchDeck));
            if (newCards.length > 0) {
              onAddCards(newCards);
              totalSaved += newCards.length;
              setRecentAdded((prev) => [...newCards, ...prev].slice(0, 8));
            }
          },
          (retryMsg) => setStatusNotice(retryMsg),
          controller.signal,
          onModelResolved
        );
        completedWordsCount += wordsChunk.length;
        setBatchProgress({
          done: Math.min(freshWords.length, completedWordsCount),
          total: freshWords.length,
        });
      } catch (err) {
        if (err instanceof CancelledError) throw err;

        if (wordsChunk.length > 1) {
          const mid = Math.ceil(wordsChunk.length / 2);
          setStatusNotice(`${wordsChunk.length} talik guruh bo‘linib qayta urinilmoqda...`);
          await runChunkWithSplit(wordsChunk.slice(0, mid));
          await runChunkWithSplit(wordsChunk.slice(mid));
          return;
        }

        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('API kalit') || msg.includes('403') || msg.includes('401')) {
          throw err;
        }
        failedWords.push(wordsChunk[0]);
        completedWordsCount += 1;
        setBatchProgress({
          done: Math.min(freshWords.length, completedWordsCount),
          total: freshWords.length,
        });
      }
    };

    try {
      for (let i = 0; i < freshWords.length; i += CHUNK_SIZE) {
        if (controller.signal.aborted) throw new CancelledError();
        if (i > 0) await new Promise((r) => setTimeout(r, 250));
        await runChunkWithSplit(freshWords.slice(i, i + CHUNK_SIZE));
      }

      setLastAddedCount(totalSaved);
      if (totalSaved > 0 && failedWords.length === 0) {
        onNotify('success', `${totalSaved} ta karta yaratildi va saqlandi!`);
        setBatchInput('');
      } else if (totalSaved > 0 && failedWords.length > 0) {
        setBatchInput(failedWords.join('\n'));
        setBatchError(
          `${totalSaved} ta karta saqlandi, lekin ${failedWords.length} ta so‘zni yaratib bo‘lmadi.`
        );
        onNotify('error', `${totalSaved} ta saqlandi, ${failedWords.length} ta so‘z qoldi.`);
      } else {
        setBatchError(
          'Hech qanday karta yaratilmadi. API kaliti, model yoki so‘zlarni tekshiring.'
        );
        onNotify('error', 'Hech qanday karta yaratilmadi.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Xatolik yuz berdi.';
      setBatchError(msg);
      const remaining =
        completedWordsCount < freshWords.length
          ? [...failedWords, ...freshWords.slice(completedWordsCount)]
          : failedWords;
      if (remaining.length > 0 && totalSaved > 0) {
        setBatchInput(remaining.join('\n'));
      }
      if (totalSaved > 0) setLastAddedCount(totalSaved);
      onNotify(err instanceof CancelledError ? 'info' : 'error', msg);
    } finally {
      abortRef.current = null;
      setIsBatchRunning(false);
    }
  };

  const handleAiFillSingle = async () => {
    if (!kanji.trim()) {
      onNotify('error', 'Avval Kanji yoki yaponcha so‘zni kiriting.');
      return;
    }
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Gemini API kaliti kiritilmagan! Avval Sozlamalarda kiriting.');
      onOpenSettings();
      return;
    }

    setIsSingleGenerating(true);
    try {
      const data = await generateSingleCardWithGemini(
        kanji.trim(),
        settings.geminiApiKey,
        settings.geminiModel,
        onModelResolved
      );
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
      onNotify('success', 'AI barcha maydonlarni to‘ldirdi!');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI bilan bog‘lanib bo‘lmadi.');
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

    const card = makeCard(
      {
        kanji: kanji.trim(),
        reading: reading.trim(),
        meaning: meaning.trim(),
        mnemonic: mnemonic.trim(),
        note: note.trim(),
        examples,
      },
      singleDeck
    );

    onAddCards([card]);
    setLastAddedCount(1);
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
    const existingSet = new Set(existingCards.map((c) => extractLookupKey(c.kanji)));
    const fresh = instantiateStarterPack(pack).filter(
      (c) => !existingSet.has(extractLookupKey(c.kanji))
    );
    if (fresh.length === 0) {
      onNotify('info', `«${pack.title}» to‘plamidagi barcha so‘zlar allaqachon lug‘atingizda bor.`);
      return;
    }
    onAddCards(fresh);
    setLastAddedCount(fresh.length);
    onNotify('success', `«${pack.title}» — ${fresh.length} ta so‘z qo‘shildi!`);
  };

  const progressPct =
    batchProgress.total > 0 ? Math.round((batchProgress.done / batchProgress.total) * 100) : 0;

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
          <span>AI Yaratish</span>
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

      {/* MODE 1: AI BATCH CREATOR */}
      {mode === 'ai' && (
        <form
          onSubmit={handleBatchGenerate}
          className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] p-4 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              Gemini AI bilan So‘z Yaratish
            </h2>
            <p className="text-xs text-[#5E675D] dark:text-[#95A399] mt-0.5">
              1 ta yoki o‘nlab yaponcha so‘z kiriting — o‘qilish, aniq o‘zbekcha ma’no, mnemonika va tabiiy gap tayyorlanadi.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#5E675D] dark:text-[#95A399]">
              Bo‘lim (Chapter / Deck)
            </label>
            <input
              list="deck-suggestions"
              value={batchDeck}
              onChange={(e) => {
                batchDeckDirtyRef.current = true;
                setBatchDeck(e.target.value);
              }}
              placeholder="Masalan: N4 Fe'llar"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/[0.1] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
            />
            {existingDecks.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {existingDecks.slice(0, 8).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      batchDeckDirtyRef.current = true;
                      setBatchDeck(d);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                      batchDeck === d
                        ? 'bg-[#2F6F4E]/14 border-[#2F6F4E]/40 text-[#2F6F4E] dark:text-[#52B788]'
                        : 'bg-[#EDE9DF]/70 dark:bg-[#1E2723] border-transparent text-[#5E675D] dark:text-[#95A399]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#5E675D] dark:text-[#95A399]">
                Yaponcha so‘zlar
              </label>
              {parsedStats.totalInput > 0 && (
                <span className="tabular-nums text-[11px] font-semibold text-[#2F6F4E] dark:text-[#52B788]">
                  {parsedStats.freshWords.length} ta yangi
                  {parsedStats.duplicateCount > 0 ? ` (${parsedStats.duplicateCount} ta bor)` : ''}
                </span>
              )}
            </div>
            <textarea
              rows={5}
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder={'Masalan:\n確認\n予約\n自由の女神\nyoki vergul bilan: 経験, 準備, 努力'}
              className="w-full px-4 py-3 rounded-2xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/[0.1] font-jp text-base focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#5E675D] dark:text-[#95A399] cursor-pointer">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="w-4 h-4 accent-[#2F6F4E] dark:accent-[#52B788] rounded"
            />
            <span>Lug‘atda bor so‘zlarni o‘tkazib yuborish</span>
          </label>

          {isBatchRunning && (
            <div className="space-y-2 p-3.5 rounded-2xl bg-[#2F6F4E]/8 dark:bg-[#52B788]/10 border border-[#2F6F4E]/20">
              <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                <span>
                  Tayyorlanmoqda: {batchProgress.done} / {batchProgress.total}
                </span>
                <span>{batchProgress.done === 0 ? 'Kutilmoqda...' : `${progressPct}%`}</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#2F6F4E] dark:bg-[#52B788] transition-all duration-300"
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                />
              </div>
              {statusNotice && (
                <p className="text-[11px] text-[#2F6F4E] dark:text-[#52B788]">{statusNotice}</p>
              )}
            </div>
          )}

          {batchError && !isBatchRunning && (
            <div className="animate-pop-in p-3.5 rounded-2xl bg-[#c93b32]/10 border border-[#c93b32]/25 flex items-start gap-2.5 text-xs text-[#a1261e] dark:text-[#ff7a70]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">{batchError}</p>
                <button type="button" onClick={onOpenSettings} className="underline font-bold">
                  Sozlamalarni tekshirish
                </button>
              </div>
            </div>
          )}

          {lastAddedCount > 0 && !isBatchRunning && (
            <div className="animate-pop-in p-3.5 rounded-2xl bg-[#2F6F4E]/12 dark:bg-[#52B788]/14 border border-[#2F6F4E]/25 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#23543A] dark:text-[#52B788]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{lastAddedCount} ta karta saqlandi!</span>
                </div>
                <button
                  type="button"
                  onClick={onGoStudy}
                  className="px-3.5 py-1.5 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-xs font-bold inline-flex items-center gap-1 shrink-0"
                >
                  Yo‘lga o‘tish
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {recentAdded.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[#2F6F4E]/20">
                  {recentAdded.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="truncate">
                        <span className="font-jp font-bold mr-1.5">{c.kanji}</span>
                        <span className="font-jp text-[#5E675D] dark:text-[#95A399] mr-1.5">
                          {c.reading}
                        </span>
                        <span>— {c.meaning}</span>
                      </div>
                      <CopyButton text={`${c.kanji} (${c.reading}) — ${c.meaning}`} iconOnly />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isBatchRunning}
              className="flex-1 py-3 px-4 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] disabled:opacity-60 text-white dark:text-[#0E1311] font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              {isBatchRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Yaratilmoqda...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Yaratish va Bo‘limga Qo‘shish
                </>
              )}
            </button>
            {isBatchRunning && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="px-4 py-3 rounded-xl bg-[#c93b32] text-white font-semibold text-xs inline-flex items-center gap-1"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                To‘xtatish
              </button>
            )}
          </div>
        </form>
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
                Kanji kiritib, AI bilan avtomatik to‘ldirishingiz ham mumkin.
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
                <Sparkles className="w-3.5 h-3.5" />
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 font-jp text-lg font-bold focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 font-jp text-base focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5E675D] dark:text-[#95A399] mb-1">
                Bo‘lim (Deck)
              </label>
              <input
                list="deck-suggestions"
                value={singleDeck}
                onChange={(e) => {
                  singleDeckDirtyRef.current = true;
                  setSingleDeck(e.target.value);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
              />
            </div>
          </div>

          <textarea
            rows={2}
            value={mnemonic}
            onChange={(e) => setMnemonic(e.target.value)}
            placeholder="Mnemonika (eslab qolish hikoyasi)..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
          />

          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="So‘z turkumi yoki izoh..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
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

      {/* MODE 3: CURATED STARTER PACKS (OFFLINE READY) */}
      {mode === 'packs' && (
        <div className="space-y-3">
          <div className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] p-5">
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              Tayyor Zen To‘plamlari (Oflayn)
            </h2>
            <p className="text-xs text-[#5E675D] dark:text-[#95A399] mt-0.5">
              Gemini API kalitisiz ham bir bosishda sinab ko‘rish uchun tabiiy gap va mnemonikali tayyor to‘plamlar.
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
    </div>
  );
}
