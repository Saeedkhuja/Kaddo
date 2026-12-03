import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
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

type AddMode = 'ai' | 'manual';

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

  // Clean Unified AI Creator state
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

  // Manual / Single Card Editor state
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

    // Smaller verified chunk size (5) reduces token truncation & timeout risk
    const CHUNK_SIZE = 5;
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
          (resolvedModel) => {
            onModelResolved(resolvedModel);
          }
        );
        completedWordsCount += wordsChunk.length;
        setBatchProgress({
          done: Math.min(freshWords.length, completedWordsCount),
          total: freshWords.length,
        });
      } catch (err) {
        if (err instanceof CancelledError) {
          throw err;
        }
        // Automatically split failed multi-word chunks instead of failing the entire batch
        if (wordsChunk.length > 1) {
          const mid = Math.ceil(wordsChunk.length / 2);
          setStatusNotice(
            `${wordsChunk.length} talik guruh bo‘linib qayta urinilmoqda...`
          );
          await runChunkWithSplit(wordsChunk.slice(0, mid));
          await runChunkWithSplit(wordsChunk.slice(mid));
          return;
        }
        // Single-word failure: stop immediately on fatal key/quota errors, otherwise record failed word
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
        if (controller.signal.aborted) {
          throw new CancelledError();
        }
        if (i > 0) {
          await new Promise((r) => setTimeout(r, 350));
        }

        const chunk = freshWords.slice(i, i + CHUNK_SIZE);
        await runChunkWithSplit(chunk);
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
        onNotify(
          'error',
          `${totalSaved} ta saqlandi, ${failedWords.length} ta so‘z qoldi.`
        );
      } else {
        setBatchError(
          'Hech qanday karta yaratilmadi. API kaliti, model yoki so‘zlarni tekshirib qayta urining.'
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
      if (totalSaved > 0) {
        setLastAddedCount(totalSaved);
      }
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
      ? [
          {
            ja: exampleJa.trim(),
            reading: exampleReading.trim(),
            uz: exampleUz.trim(),
          },
        ]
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

  const progressPct =
    batchProgress.total > 0
      ? Math.round((batchProgress.done / batchProgress.total) * 100)
      : 0;

  return (
    <div className="space-y-4 animate-pop-in">
      {/* Clean macOS 2-mode Segmented Control */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] max-w-md mx-auto">
        <button
          type="button"
          onClick={() => setMode('ai')}
          className={`py-2 px-3 rounded-[9px] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'ai'
              ? 'bg-white dark:bg-[#2a2e39] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm'
              : 'text-[#6e6e73] dark:text-[#9898a6]'
          }`}
        >
          <Sparkles className={`w-4 h-4 ${mode === 'ai' ? 'text-[#007aff] dark:text-[#0a84ff]' : ''}`} />
          <span>AI bilan yaratish</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('manual')}
          className={`py-2 px-3 rounded-[9px] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'manual'
              ? 'bg-white dark:bg-[#2a2e39] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm'
              : 'text-[#6e6e73] dark:text-[#9898a6]'
          }`}
        >
          <PenLine className={`w-4 h-4 ${mode === 'manual' ? 'text-[#007aff] dark:text-[#0a84ff]' : ''}`} />
          <span>Qo‘lda kiritish</span>
        </button>
      </div>

      {/* MODE 1: STREAMLINED AI CREATOR (1 OR MANY WORDS) */}
      {mode === 'ai' && (
        <form
          onSubmit={handleBatchGenerate}
          className="mac-card rounded-2xl bg-white dark:bg-[#181b22] border border-black/[0.07] dark:border-white/[0.08] p-4 sm:p-6 space-y-4"
        >
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              So‘z va Kanji yaratish
            </h2>
            <p className="text-xs text-[#6e6e73] dark:text-[#9898a6] mt-0.5">
              1 ta yoki bir nechta yaponcha so‘z kiriting — o‘qilishi, tarjimasi, mnemonika va tabiiy gap avtomatik tayyorlanadi.
            </p>
          </div>

          {/* Deck Selector with Quick Chips */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6]">
              Bo‘lim (Deck)
            </label>
            <input
              list="deck-suggestions"
              value={batchDeck}
              onChange={(e) => {
                batchDeckDirtyRef.current = true;
                setBatchDeck(e.target.value);
              }}
              placeholder="Masalan: Asosiy03"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#007aff]"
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
                        ? 'bg-[#007aff]/12 border-[#007aff]/40 text-[#007aff] dark:text-[#409cff]'
                        : 'bg-[#f2f2f7] dark:bg-[#222630] border-transparent text-[#6e6e73] dark:text-[#9898a6] hover:text-[#1d1d1f] dark:hover:text-white'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Words Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6]">
                Yaponcha so‘zlar
              </label>
              {parsedStats.totalInput > 0 && (
                <span className="tabular-nums text-[11px] font-semibold text-[#007aff] dark:text-[#409cff]">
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
              className="w-full px-4 py-3 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] font-jp text-base focus:outline-none focus:ring-2 focus:ring-[#007aff]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#6e6e73] dark:text-[#9898a6] cursor-pointer">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="w-4 h-4 accent-[#007aff] rounded"
            />
            <span>Lug‘atda bor so‘zlarni o‘tkazib yuborish</span>
          </label>

          {/* Progress */}
          {isBatchRunning && (
            <div className="space-y-2 p-3.5 rounded-xl bg-[#007aff]/8 dark:bg-[#0a84ff]/10 border border-[#007aff]/20">
              <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                <span>
                  Tayyorlanmoqda: {batchProgress.done} / {batchProgress.total}
                </span>
                <span>{batchProgress.done === 0 ? 'Kutilmoqda...' : `${progressPct}%`}</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#007aff] dark:bg-[#0a84ff] transition-all duration-300"
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                />
              </div>
              {statusNotice && (
                <p className="text-[11px] text-[#007aff] dark:text-[#409cff]">{statusNotice}</p>
              )}
            </div>
          )}

          {batchError && !isBatchRunning && (
            <div className="animate-pop-in p-3.5 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/25 flex items-start gap-2.5 text-xs text-[#d70015] dark:text-[#ff453a]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">{batchError}</p>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="underline font-bold"
                >
                  Sozlamalarni tekshirish
                </button>
              </div>
            </div>
          )}

          {lastAddedCount > 0 && !isBatchRunning && (
            <div className="animate-pop-in p-3.5 rounded-xl bg-[#30d158]/12 border border-[#30d158]/25 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#248a3d] dark:text-[#30d158]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{lastAddedCount} ta karta saqlandi!</span>
                </div>
                <button
                  type="button"
                  onClick={onGoStudy}
                  className="px-3.5 py-1.5 rounded-lg bg-[#248a3d] dark:bg-[#30d158] text-white dark:text-[#0c0e13] text-xs font-bold inline-flex items-center gap-1 shrink-0"
                >
                  O‘rganishga o‘tish
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {recentAdded.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[#30d158]/20">
                  {recentAdded.slice(0, 4).map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 text-xs select-text"
                    >
                      <div className="truncate">
                        <span className="font-jp font-bold">{c.kanji}</span>
                        {c.reading && (
                          <span className="font-jp text-[#6e6e73] dark:text-[#9898a6] ml-1.5">
                            ({c.reading})
                          </span>
                        )}
                        <span className="ml-2 text-[#1d1d1f] dark:text-[#e5e5ea]">
                          — {c.meaning}
                        </span>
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
              className="flex-1 py-3 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] dark:hover:bg-[#3397ff] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all"
            >
              {isBatchRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Yaratilmoqda...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Kartalarni yaratish
                </>
              )}
            </button>

            {isBatchRunning && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="px-4 py-3 rounded-xl bg-black/6 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 font-semibold text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                To‘xtatish
              </button>
            )}
          </div>
        </form>
      )}

      {/* MODE 2: CLEAN MANUAL SINGLE CARD CREATOR */}
      {mode === 'manual' && (
        <form
          onSubmit={handleSingleSave}
          className="mac-card animate-pop-in rounded-2xl bg-white dark:bg-[#181b22] border border-black/[0.07] dark:border-white/[0.08] p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6] mb-1">
                Kanji / So‘z *
              </label>
              <input
                value={kanji}
                onChange={(e) => setKanji(e.target.value)}
                placeholder="Masalan: 確認"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] font-jp text-lg font-bold focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleAiFillSingle()}
              disabled={isSingleGenerating}
              className="px-4 py-2.5 h-[46px] rounded-xl bg-[#5e5ce6]/14 hover:bg-[#5e5ce6]/22 disabled:opacity-60 text-[#5856d6] dark:text-[#8e8cff] font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-all"
            >
              {isSingleGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              AI to‘ldirsin
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6] mb-1">
                Hiragana / Katakana
              </label>
              <input
                value={reading}
                onChange={(e) => setReading(e.target.value)}
                placeholder="かくにん"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] font-jp text-base focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6] mb-1">
                Bo‘lim (Deck)
              </label>
              <input
                list="deck-suggestions"
                value={singleDeck}
                onChange={(e) => {
                  singleDeckDirtyRef.current = true;
                  setSingleDeck(e.target.value);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6] mb-1">
              O‘zbekcha ma’nosi *
            </label>
            <input
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder="tasdiqlash, tekshirib ko‘rish"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6] mb-1">
                Mnemonika (hikoya)
              </label>
              <textarea
                rows={2}
                value={mnemonic}
                onChange={(e) => setMnemonic(e.target.value)}
                placeholder="Eslab qolish usuli..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6] mb-1">
                Izoh / Farqi
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Qo‘shimcha eslatma..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>
          </div>

          {/* Natural Example Sentence */}
          <div className="p-3.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.06] dark:border-white/[0.08] space-y-2">
            <label className="block text-xs font-semibold text-[#007aff] dark:text-[#409cff]">
              Tabiiy gap (Misol)
            </label>
            <input
              value={exampleJa}
              onChange={(e) => setExampleJa(e.target.value)}
              placeholder="Yaponcha gap (masalan: メールの内容を確認しました。)"
              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#181b22] border border-black/[0.07] dark:border-white/[0.08] font-jp text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={exampleReading}
                onChange={(e) => setExampleReading(e.target.value)}
                placeholder="Kana o‘qilishi..."
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#181b22] border border-black/[0.07] dark:border-white/[0.08] font-jp text-xs focus:outline-none"
              />
              <input
                value={exampleUz}
                onChange={(e) => setExampleUz(e.target.value)}
                placeholder="O‘zbekcha tarjima..."
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#181b22] border border-black/[0.07] dark:border-white/[0.08] text-xs focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all"
          >
            <Plus className="w-4 h-4" />
            Lug‘atga saqlash
          </button>
        </form>
      )}

      <datalist id="deck-suggestions">
        {existingDecks.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
    </div>
  );
}
