import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-react';
import {
  CancelledError,
  generateCardsBatchWithGemini,
  generateSingleCardWithGemini,
} from '../lib/gemini';
import { getAiLoadingQuip } from '../lib/humor';
import { createUuid } from '../lib/storage';
import { Card, UserSettings } from '../types';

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

type AddMode = 'batch' | 'single' | 'manual';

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
  const [mode, setMode] = useState<AddMode>('batch');
  const [lastAddedCount, setLastAddedCount] = useState(0);

  // Batch AI state
  const [batchInput, setBatchInput] = useState('');
  const [batchDeck, setBatchDeck] = useState('Asosiy');
  const [batchChunkSize, setBatchChunkSize] = useState<12 | 1>(12);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [elapsedSec, setElapsedSec] = useState(0);
  const [streamedLabels, setStreamedLabels] = useState<string[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [loadingQuip, setLoadingQuip] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  // Single word + AI state
  const [kanji, setKanji] = useState('');
  const [reading, setReading] = useState('');
  const [meaning, setMeaning] = useState('');
  const [mnemonic, setMnemonic] = useState('');
  const [note, setNote] = useState('');
  const [compoundsText, setCompoundsText] = useState('');
  const [singleDeck, setSingleDeck] = useState('Asosiy');
  const [isSingleGenerating, setIsSingleGenerating] = useState(false);

  // Manual quick import state
  const [manualText, setManualText] = useState('');
  const [manualDeck, setManualDeck] = useState('Asosiy');

  useEffect(() => {
    if (!isBatchRunning) return;
    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isBatchRunning]);

  const makeCard = (
    data: {
      kanji: string;
      reading: string;
      meaning: string;
      mnemonic: string;
      note: string;
      compounds: string[];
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
      compounds: data.compounds,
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

  const handleStopBatch = () => {
    abortRef.current?.abort();
  };

  const handleBatchGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Gemini API kaliti kiritilmagan! Avval ⚙️ Sozlamalar da kiriting.');
      onOpenSettings();
      return;
    }

    const parsedWords = batchInput
      .split(/[\n,、;；\t]+/)
      .flatMap((segment) => {
        const cleaned = segment.replace(/^\d+[.)\-•\s]+/, '').trim();
        if (!cleaned) return [];
        if (/[()]/.test(cleaned)) return [cleaned];
        return cleaned.split(/\s+/).filter(Boolean);
      });

    // Deduplicate inside input
    const uniqueInput = Array.from(new Set(parsedWords));
    const existingSet = new Set(existingCards.map((c) => c.kanji.trim()));
    const words = skipDuplicates
      ? uniqueInput.filter((w) => !existingSet.has(w))
      : uniqueInput;

    const skippedCount = uniqueInput.length - words.length;

    if (uniqueInput.length === 0) {
      onNotify('error', 'Kamida bitta yaponcha so‘z kiriting.');
      return;
    }

    if (words.length === 0) {
      onNotify(
        'info',
        `Kiritilgan ${uniqueInput.length} ta so‘zning barchasi lug‘atingizda allaqachon mavjud.`
      );
      return;
    }

    if (skippedCount > 0) {
      onNotify('info', `${skippedCount} ta takroriy so‘z o‘tkazib yuborildi.`);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setLastAddedCount(0);
    setBatchError(null);
    setStreamedLabels([]);
    setElapsedSec(0);
    setIsBatchRunning(true);
    setBatchProgress({ done: 0, total: words.length });
    setLoadingQuip(settings.humorEnabled ? getAiLoadingQuip() : '');

    const CHUNK_SIZE = batchChunkSize;
    let totalSaved = 0;
    let completedWordsCount = 0;

    try {
      for (let i = 0; i < words.length; i += CHUNK_SIZE) {
        if (controller.signal.aborted) {
          throw new CancelledError();
        }
        if (i > 0) {
          await new Promise((r) => setTimeout(r, CHUNK_SIZE === 1 ? 300 : 400));
        }
        const chunk = words.slice(i, i + CHUNK_SIZE);
        if (settings.humorEnabled) {
          setLoadingQuip(getAiLoadingQuip());
        }

        await generateCardsBatchWithGemini(
          chunk,
          settings.geminiApiKey,
          settings.geminiModel,
          (receivedItems) => {
            const newCards = receivedItems.map((item) => makeCard(item, batchDeck));
            if (newCards.length > 0) {
              onAddCards(newCards);
              totalSaved += newCards.length;
              setStreamedLabels((prev) => [
                ...prev.slice(-6),
                ...newCards.map((c) => `${c.kanji} — ${c.meaning}`),
              ].slice(-6));
            }
          },
          (retryMsg) => {
            setLoadingQuip(retryMsg);
          },
          controller.signal,
          (resolvedModel) => {
            onModelResolved(resolvedModel);
            onNotify('info', `Faol model avtomatik tanlandi: ${resolvedModel}`);
          }
        );

        completedWordsCount += chunk.length;
        setBatchProgress({
          done: Math.min(words.length, completedWordsCount),
          total: words.length,
        });
      }

      setLastAddedCount(totalSaved);
      onNotify('success', `${totalSaved} ta karta tayyor bo‘ldi va lug‘atga saqlandi! 🎉`);
      setBatchInput('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Xatolik yuz berdi.';
      setBatchError(msg);
      if (completedWordsCount > 0 && completedWordsCount < words.length) {
        setBatchInput(words.slice(completedWordsCount).join('\n'));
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
      onNotify('error', 'Avval Kanji yoki yaponcha so‘zni yozing.');
      return;
    }
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Gemini API kaliti kiritilmagan! Avval ⚙️ Sozlamalar da kiriting.');
      onOpenSettings();
      return;
    }

    setIsSingleGenerating(true);
    try {
      const data = await generateSingleCardWithGemini(
        kanji.trim(),
        settings.geminiApiKey,
        settings.geminiModel,
        (resolvedModel) => {
          onModelResolved(resolvedModel);
          onNotify('info', `Faol model avtomatik tanlandi: ${resolvedModel}`);
        }
      );
      setKanji(data.kanji || kanji.trim());
      setReading(data.reading);
      setMeaning(data.meaning);
      setMnemonic(data.mnemonic);
      setNote(data.note);
      setCompoundsText(data.compounds.join('\n'));
      onNotify('success', 'AI barcha maydonlarni to‘ldirdi! Tekshirib saqlang ✨');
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

    const compounds = compoundsText
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);

    const card = makeCard(
      {
        kanji: kanji.trim(),
        reading: reading.trim(),
        meaning: meaning.trim(),
        mnemonic: mnemonic.trim(),
        note: note.trim(),
        compounds,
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
    setCompoundsText('');
  };

  const handleManualImport = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = manualText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      onNotify('error', 'Kamida bitta qator kiriting.');
      return;
    }

    const parsedCards: Card[] = [];
    for (const line of lines) {
      const parts = line.split('|').map((p) => p.trim());
      const [k, r = '', m = '', mn = ''] = parts;
      if (!k || !m) continue;
      parsedCards.push(
        makeCard(
          {
            kanji: k,
            reading: r,
            meaning: m,
            mnemonic: mn,
            note: '',
            compounds: [],
          },
          manualDeck
        )
      );
    }

    if (parsedCards.length === 0) {
      onNotify(
        'error',
        'Format noto‘g‘ri. Misol: 予約 | よやく | bron qilish | Oldindan joy band qilish'
      );
      return;
    }

    onAddCards(parsedCards);
    setLastAddedCount(parsedCards.length);
    onNotify('success', `${parsedCards.length} ta so‘z muvaffaqiyatli qo‘shildi!`);
    setManualText('');
  };

  const progressPct =
    batchProgress.total > 0
      ? Math.round((batchProgress.done / batchProgress.total) * 100)
      : 0;

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#e9e3d7] dark:bg-[#171b24] border border-[#dfd8c9] dark:border-[#262c3a]">
        <button
          onClick={() => setMode('batch')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'batch'
              ? 'bg-[#faf8f3] dark:bg-[#222836] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
              : 'text-[#5a5e67] dark:text-[#8f96a4]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span className="truncate">AI Ro‘yxat</span>
        </button>
        <button
          onClick={() => setMode('single')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'single'
              ? 'bg-[#faf8f3] dark:bg-[#222836] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
              : 'text-[#5a5e67] dark:text-[#8f96a4]'
          }`}
        >
          <Wand2 className="w-4 h-4 shrink-0" />
          <span className="truncate">Bitta so‘z</span>
        </button>
        <button
          onClick={() => setMode('manual')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'manual'
              ? 'bg-[#faf8f3] dark:bg-[#222836] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
              : 'text-[#5a5e67] dark:text-[#8f96a4]'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span className="truncate">Tezkor import</span>
        </button>
      </div>

      {/* Mode 1: Batch AI */}
      {mode === 'batch' && (
        <form
          onSubmit={handleBatchGenerate}
          className="animate-pop-in rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] p-4 sm:p-6 space-y-4 shadow-sm"
        >
          <div>
            <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#c5584e] dark:text-[#e28279]" />
              AI bilan ro‘yxatdan birato‘la yaratish
            </h2>
            <p className="text-xs sm:text-sm text-[#5a5e67] dark:text-[#959ca8] mt-1">
              Yaponcha so‘zlarni vergul yoki yangi qator bilan kiriting — Gemini AI barchasini
              o‘zbekcha mnemonika va qo‘shma so‘zlar bilan tayyorlab beradi.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1.5">
              Bo‘lim (Deck) nomi
            </label>
            <input
              list="deck-suggestions"
              value={batchDeck}
              onChange={(e) => setBatchDeck(e.target.value)}
              placeholder="Masalan: N3 Fe’llar yoki Kundalik"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1.5">
              Yuborish rejimi
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBatchRunning}
                onClick={() => setBatchChunkSize(12)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all ${
                  batchChunkSize === 12
                    ? 'bg-[#c5584e]/12 border-[#c5584e] text-[#b5483e] dark:text-[#e58a81]'
                    : 'bg-[#f4f0e8] dark:bg-[#12151b] border-[#dfd8c9] dark:border-[#2a303d] text-[#5a5e67] dark:text-[#959ca8]'
                }`}
              >
                Tezkor (12 tadan ⚡)
              </button>
              <button
                type="button"
                disabled={isBatchRunning}
                onClick={() => setBatchChunkSize(1)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all ${
                  batchChunkSize === 1
                    ? 'bg-[#c5584e]/12 border-[#c5584e] text-[#b5483e] dark:text-[#e58a81]'
                    : 'bg-[#f4f0e8] dark:bg-[#12151b] border-[#dfd8c9] dark:border-[#2a303d] text-[#5a5e67] dark:text-[#959ca8]'
                }`}
              >
                Bittadan (1 tadan)
              </button>
            </div>
            <p className="text-[11px] text-[#6c707a] dark:text-[#959ca8] mt-1.5 leading-snug">
              {batchChunkSize === 12
                ? 'Tavsiya etiladi: 71 ta so‘z atigi 6 ta so‘rovda ~25–35 soniyada tayyor bo‘ladi va 10 RPM limitga urilmaydi.'
                : 'Har bir so‘z alohida boradi. Bepul kalitda daqiqasiga 10 ta limit borligi sabab 429 chiqsa o‘zi kutib davom etadi.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1.5">
              Yaponcha so‘zlar ro‘yxati
            </label>
            <textarea
              rows={5}
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder={'登録, 確認, 予約\nまたは\n経験\n準備'}
              className="w-full px-4 py-3 rounded-2xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] font-jp text-base focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#5a5e67] dark:text-[#959ca8] cursor-pointer">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="w-4 h-4 accent-[#c5584e] rounded"
            />
            <span>Lug‘atda bor takroriy so‘zlarni o‘tkazib yuborish</span>
          </label>

          {isBatchRunning && (
            <div className="space-y-2.5 p-3.5 rounded-2xl bg-[#c5584e]/8 border border-[#c5584e]/25">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>
                  Bajarildi: {batchProgress.done} / {batchProgress.total} ({elapsedSec}s)
                </span>
                <span>
                  {batchProgress.done === 0 ? 'Gemini ishlamoqda...' : `${progressPct}%`}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#e6e0d4] dark:bg-[#262c38] overflow-hidden">
                <div
                  className={`h-full bg-gradient-to-r from-[#c5584e] to-[#3b9b6d] transition-all duration-300 ${
                    batchProgress.done === 0 ? 'animate-pulse' : ''
                  }`}
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                />
              </div>
              {streamedLabels.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {streamedLabels.map((lbl, idx) => (
                    <span
                      key={idx}
                      className="font-jp px-2 py-0.5 rounded-lg bg-[#3b9b6d]/14 text-[#2b7d56] dark:text-[#68c798] text-[11px] font-medium"
                    >
                      ✓ {lbl}
                    </span>
                  ))}
                </div>
              )}
              {loadingQuip && (
                <p className="text-xs text-[#b5483e] dark:text-[#e58a81]">{loadingQuip}</p>
              )}
            </div>
          )}

          {batchError && !isBatchRunning && (
            <div className="animate-pop-in p-3.5 rounded-2xl bg-[#c5584e]/10 border border-[#c5584e]/30 flex items-start gap-2.5 text-xs sm:text-sm text-[#b5483e] dark:text-[#e58a81]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">{batchError}</p>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="underline font-bold text-xs"
                >
                  ⚙️ Sozlamalarni tekshirish
                </button>
              </div>
            </div>
          )}

          {lastAddedCount > 0 && !isBatchRunning && (
            <div className="animate-pop-in p-3.5 rounded-2xl bg-[#3b9b6d]/12 border border-[#3b9b6d]/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#2b7d56] dark:text-[#68c798]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{lastAddedCount} ta karta lug‘atga saqlandi!</span>
              </div>
              <button
                type="button"
                onClick={onGoStudy}
                className="px-3.5 py-2 rounded-xl bg-[#3b9b6d] hover:bg-[#31855c] text-[#faf8f3] text-xs font-bold inline-flex items-center gap-1 shrink-0"
              >
                Mashqni boshlash
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isBatchRunning}
              className="flex-1 py-3.5 rounded-2xl bg-[#d4a64a] hover:bg-[#c5963a] disabled:opacity-60 text-[#0f1218] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all"
            >
              {isBatchRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Kartalar tayyorlanmoqda...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  AI bilan kartalar yaratish
                </>
              )}
            </button>

            {isBatchRunning && (
              <button
                type="button"
                onClick={handleStopBatch}
                className="px-4 py-3.5 rounded-2xl bg-[#efeae0] dark:bg-[#242934] hover:bg-[#e3dcd0] dark:hover:bg-[#2e3442] font-bold text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                To‘xtatish
              </button>
            )}
          </div>
        </form>
      )}

      {/* Mode 2: Single Word + AI Fill */}
      {mode === 'single' && (
        <form
          onSubmit={handleSingleSave}
          className="animate-pop-in rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] p-4 sm:p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
                Kanji / So‘z *
              </label>
              <input
                value={kanji}
                onChange={(e) => setKanji(e.target.value)}
                placeholder="Masalan: 確認"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] font-jp text-lg font-bold focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleAiFillSingle()}
              disabled={isSingleGenerating}
              className="px-4 py-2.5 h-[46px] rounded-xl bg-[#5a6ad4] hover:bg-[#4b5bc4] disabled:opacity-60 text-[#faf8f3] font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 shadow-sm active:scale-95 transition-all"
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
              <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
                Hiragana o‘qilishi
              </label>
              <input
                value={reading}
                onChange={(e) => setReading(e.target.value)}
                placeholder="かくにん"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] font-jp text-base focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
                Bo‘lim (Deck)
              </label>
              <input
                list="deck-suggestions"
                value={singleDeck}
                onChange={(e) => setSingleDeck(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
              O‘zbekcha ma’nosi *
            </label>
            <input
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder="tasdiqlash, tekshirib ko‘rish"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
              🧠 Kanji hikoyasi (Mnemonika)
            </label>
            <textarea
              rows={3}
              value={mnemonic}
              onChange={(e) => setMnemonic(e.target.value)}
              placeholder="Radikallar orqali eslab qolish hikoyasi..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
              💡 Farqi / Izoh
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="O‘xshash so‘zlardan farqi..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
              🔗 Qo‘shma so‘zlar (har birini yangi qatorda)
            </label>
            <textarea
              rows={2}
              value={compoundsText}
              onChange={(e) => setCompoundsText(e.target.value)}
              placeholder="再確認 (qayta tasdiqlash)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] font-jp text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all"
          >
            <Plus className="w-4 h-4" />
            Lug‘atga saqlash
          </button>
        </form>
      )}

      {/* Mode 3: Manual Quick Import */}
      {mode === 'manual' && (
        <form
          onSubmit={handleManualImport}
          className="animate-pop-in rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] p-4 sm:p-6 space-y-4 shadow-sm"
        >
          <div>
            <h2 className="text-base font-extrabold">Qo‘lda tezkor ro‘yxat importi</h2>
            <p className="text-xs text-[#5a5e67] dark:text-[#959ca8] mt-1">
              Har bir qatorni{' '}
              <code className="px-1.5 py-0.5 rounded bg-[#efeae0] dark:bg-[#242934]">
                Kanji | Hiragana | Ma'nosi | Hikoya (ixtiyoriy)
              </code>{' '}
              formatida kiriting.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5a5e67] dark:text-[#959ca8] mb-1">
              Bo‘lim (Deck)
            </label>
            <input
              list="deck-suggestions"
              value={manualDeck}
              onChange={(e) => setManualDeck(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
            />
          </div>

          <textarea
            rows={6}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder={
              '休む | やすむ | dam olmoq | 亻(odam) + 木(daraxt) — daraxt tagida dam olayotgan odam\n予約 | よやく | bron qilish'
            }
            className="w-full px-4 py-3 rounded-2xl bg-[#f4f0e8] dark:bg-[#12151b] border border-[#dfd8c9] dark:border-[#2a303d] font-jp text-sm focus:outline-none focus:ring-2 focus:ring-[#c5584e]"
          />

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-all"
          >
            <Plus className="w-4 h-4" />
            Ro‘yxatni qo‘shish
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
