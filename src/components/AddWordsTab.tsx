import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { generateCardsBatchWithGemini, generateSingleCardWithGemini } from '../lib/gemini';
import { getAiLoadingQuip } from '../lib/humor';
import { createUuid } from '../lib/storage';
import { Card, UserSettings } from '../types';

interface AddWordsTabProps {
  existingDecks: string[];
  settings: UserSettings;
  onAddCards: (newCards: Card[]) => void;
  onGoStudy: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
  onOpenSettings: () => void;
}

type AddMode = 'batch' | 'single' | 'manual';

export function AddWordsTab({
  existingDecks,
  settings,
  onAddCards,
  onGoStudy,
  onNotify,
  onOpenSettings,
}: AddWordsTabProps) {
  const [mode, setMode] = useState<AddMode>('batch');
  const [lastAddedCount, setLastAddedCount] = useState(0);

  // Batch AI state
  const [batchInput, setBatchInput] = useState('');
  const [batchDeck, setBatchDeck] = useState('Asosiy');
  const [batchChunkSize, setBatchChunkSize] = useState<1 | 10>(1);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [streamedLabels, setStreamedLabels] = useState<string[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [loadingQuip, setLoadingQuip] = useState('');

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

  const handleBatchGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Gemini API kaliti kiritilmagan! Avval ⚙️ Sozlamalar da kiriting.');
      onOpenSettings();
      return;
    }

    const words = batchInput
      .split(/[\n,、;；\t]+/)
      .flatMap((segment) => {
        const cleaned = segment.replace(/^\d+[.)\-•\s]+/, '').trim();
        if (!cleaned) return [];
        // Split space-separated words unless the line looks like a glossed phrase
        if (/[()]/.test(cleaned)) return [cleaned];
        return cleaned.split(/\s+/).filter(Boolean);
      });

    if (words.length === 0) {
      onNotify('error', 'Kamida bitta yaponcha so‘z kiriting.');
      return;
    }

    setLastAddedCount(0);
    setBatchError(null);
    setStreamedLabels([]);
    setIsBatchRunning(true);
    setBatchProgress({ done: 0, total: words.length });
    setLoadingQuip(settings.humorEnabled ? getAiLoadingQuip() : '');

    const CHUNK_SIZE = batchChunkSize;
    let totalSaved = 0;
    let completedWordsCount = 0;
    const pendingSaveBuffer: Card[] = [];

    const flushSaveBuffer = () => {
      if (pendingSaveBuffer.length > 0) {
        onAddCards(pendingSaveBuffer.splice(0, pendingSaveBuffer.length));
      }
    };

    try {
      for (let i = 0; i < words.length; i += CHUNK_SIZE) {
        if (i > 0) {
          await new Promise((r) => setTimeout(r, CHUNK_SIZE === 1 ? 250 : 500));
        }
        const chunk = words.slice(i, i + CHUNK_SIZE);
        if (settings.humorEnabled) {
          setLoadingQuip(getAiLoadingQuip());
        }
        await generateCardsBatchWithGemini(
          chunk,
          settings.geminiApiKey,
          settings.geminiModel,
          (streamedItem) => {
            const card = makeCard(streamedItem, batchDeck);
            pendingSaveBuffer.push(card);
            if (pendingSaveBuffer.length >= 5) {
              flushSaveBuffer();
            }
            totalSaved += 1;
            setBatchProgress((prev) => ({
              done: Math.min(prev.total, totalSaved),
              total: prev.total,
            }));
            setStreamedLabels((prev) => [
              ...prev.slice(-5),
              `${card.kanji} — ${card.meaning}`,
            ]);
          },
          (retryMsg) => {
            setLoadingQuip(retryMsg);
          }
        );
        flushSaveBuffer();
        completedWordsCount += chunk.length;
      }

      setLastAddedCount(totalSaved);
      onNotify('success', `${totalSaved} ta karta tayyor bo‘ldi va lug‘atga saqlandi! 🎉`);
      setBatchInput('');
    } catch (err) {
      flushSaveBuffer();
      const msg = err instanceof Error ? err.message : 'Xatolik yuz berdi.';
      setBatchError(msg);
      const savedOrCompleted = Math.max(completedWordsCount, totalSaved);
      if (savedOrCompleted > 0 && savedOrCompleted < words.length) {
        setBatchInput(words.slice(savedOrCompleted).join('\n'));
      }
      if (totalSaved > 0) {
        setLastAddedCount(totalSaved);
      }
      onNotify('error', msg);
    } finally {
      flushSaveBuffer();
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
        settings.geminiModel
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
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          onClick={() => setMode('batch')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'batch'
              ? 'bg-white dark:bg-slate-800 text-rose-500 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span className="truncate">AI Ro‘yxat</span>
        </button>
        <button
          onClick={() => setMode('single')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'single'
              ? 'bg-white dark:bg-slate-800 text-rose-500 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Wand2 className="w-4 h-4 shrink-0" />
          <span className="truncate">Bitta so‘z</span>
        </button>
        <button
          onClick={() => setMode('manual')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'manual'
              ? 'bg-white dark:bg-slate-800 text-rose-500 shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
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
          className="animate-pop-in rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 shadow-sm"
        >
          <div>
            <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-rose-500" />
              AI bilan ro‘yxatdan birato‘la yaratish
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Yaponcha so‘zlarni vergul yoki yangi qator bilan yozing. Ilova ularni real vaqtda
              Gemini AI orqali to‘liq o‘zbekcha kartalarga aylantiradi.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Bo‘lim (Deck) nomi
            </label>
            <input
              list="deck-suggestions"
              value={batchDeck}
              onChange={(e) => setBatchDeck(e.target.value)}
              placeholder="Masalan: N3 Fe’llar yoki Kundalik"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Yuborish rejimi
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBatchRunning}
                onClick={() => setBatchChunkSize(1)}
                className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                  batchChunkSize === 1
                    ? 'bg-rose-500/12 border-rose-500 text-rose-600 dark:text-rose-400'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Bittadan (1 tadan)
              </button>
              <button
                type="button"
                disabled={isBatchRunning}
                onClick={() => setBatchChunkSize(10)}
                className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                  batchChunkSize === 10
                    ? 'bg-rose-500/12 border-rose-500 text-rose-600 dark:text-rose-400'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Tezkor (10 tadan ⚡)
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {batchChunkSize === 1
                ? 'Har bir so‘z bittadan borib, bittadan qaytadi. Bepul Gemini kalitda daqiqasiga ~10 ta limit bor (429 bo‘lsa o‘zi kutib davom etadi).'
                : '71 ta so‘z atigi 8 ta so‘rovda ~25 soniyada tayyor bo‘ladi (limitga tushmaydi).'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Yaponcha so‘zlar ro‘yxati
            </label>
            <textarea
              rows={5}
              value={batchInput}
              onChange={(e) => setBatchInput(e.target.value)}
              placeholder={'登録, 確認, 予約\nまたは\n経験\n準備'}
              className="w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-jp text-base focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {isBatchRunning && (
            <div className="space-y-2.5 p-3.5 rounded-2xl bg-rose-500/8 border border-rose-500/20">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>
                  Yaratilmoqda: {batchProgress.done} / {batchProgress.total}
                </span>
                <span>
                  {batchProgress.done === 0 ? 'Gemini ulanmoqda...' : `${progressPct}%`}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full bg-gradient-to-r from-rose-500 to-orange-500 transition-all duration-300 ${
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
                      className="font-jp px-2 py-0.5 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium"
                    >
                      ✓ {lbl}
                    </span>
                  ))}
                </div>
              )}
              {loadingQuip && (
                <p className="text-xs text-rose-600 dark:text-rose-300">{loadingQuip}</p>
              )}
            </div>
          )}

          {batchError && !isBatchRunning && (
            <div className="animate-pop-in p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs sm:text-sm text-rose-600 dark:text-rose-300">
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
            <div className="animate-pop-in p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{lastAddedCount} ta karta lug‘atga saqlandi!</span>
              </div>
              <button
                type="button"
                onClick={onGoStudy}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
              >
                Mashqni boshlash
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={isBatchRunning}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-500/25 active:scale-[0.99] transition-all"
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
        </form>
      )}

      {/* Mode 2: Single Word + AI Fill */}
      {mode === 'single' && (
        <form
          onSubmit={handleSingleSave}
          className="animate-pop-in rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Kanji / So‘z *
              </label>
              <input
                value={kanji}
                onChange={(e) => setKanji(e.target.value)}
                placeholder="Masalan: 確認"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-jp text-lg font-bold focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleAiFillSingle()}
              disabled={isSingleGenerating}
              className="px-4 py-2.5 h-[46px] rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-600 hover:to-violet-600 disabled:opacity-60 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 shadow-md shadow-indigo-500/20 active:scale-95 transition-all"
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
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Hiragana o‘qilishi
              </label>
              <input
                value={reading}
                onChange={(e) => setReading(e.target.value)}
                placeholder="かくにん"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-jp text-base focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Bo‘lim (Deck)
              </label>
              <input
                list="deck-suggestions"
                value={singleDeck}
                onChange={(e) => setSingleDeck(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              O‘zbekcha ma’nosi *
            </label>
            <input
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder="tasdiqlash, tekshirib ko‘rish"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              🧠 Kanji hikoyasi (Mnemonika)
            </label>
            <textarea
              rows={3}
              value={mnemonic}
              onChange={(e) => setMnemonic(e.target.value)}
              placeholder="Radikallar orqali eslab qolish hikoyasi..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              💡 Farqi / Izoh
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="O‘xshash so‘zlardan farqi..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              🔗 Qo‘shma so‘zlar (har birini yangi qatorda)
            </label>
            <textarea
              rows={2}
              value={compoundsText}
              onChange={(e) => setCompoundsText(e.target.value)}
              placeholder="再確認 (qayta tasdiqlash)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-jp text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20 active:scale-[0.99] transition-all"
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
          className="animate-pop-in rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 shadow-sm"
        >
          <div>
            <h2 className="text-base font-extrabold">Qo‘lda tezkor ro‘yxat importi</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Har bir qatorni{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                Kanji | Hiragana | Ma'nosi | Hikoya (ixtiyoriy)
              </code>{' '}
              formatida kiriting.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Bo‘lim (Deck)
            </label>
            <input
              list="deck-suggestions"
              value={manualDeck}
              onChange={(e) => setManualDeck(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <textarea
            rows={6}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder={
              '休む | やすむ | dam olmoq | 亻(odam) + 木(daraxt) — daraxt tagida dam olayotgan odam\n予約 | よやく | bron qilish'
            }
            className="w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-jp text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
          />

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20 active:scale-[0.99] transition-all"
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
