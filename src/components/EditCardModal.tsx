import { useEffect, useState } from 'react';
import { Loader2, Save, Sparkles, X } from 'lucide-react';
import { generateSingleCardWithGemini } from '../lib/gemini';
import { encodeExamplesToStorage, getCardExamples } from '../lib/storage';
import { Card, ExampleSentence, UserSettings } from '../types';

interface EditCardModalProps {
  card: Card;
  settings: UserSettings;
  onSave: (updated: Card) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
  onModelResolved: (model: string) => void;
  onClose: () => void;
}

export function EditCardModal({
  card,
  settings,
  onSave,
  onNotify,
  onModelResolved,
  onClose,
}: EditCardModalProps) {
  const initialExamples = getCardExamples(card);
  const firstEx = initialExamples[0] || { ja: '', reading: '', uz: '' };

  const [kanji, setKanji] = useState(card.kanji);
  const [reading, setReading] = useState(card.reading);
  const [meaning, setMeaning] = useState(card.meaning);
  const [mnemonic, setMnemonic] = useState(card.mnemonic);
  const [note, setNote] = useState(card.note);
  const [exampleJa, setExampleJa] = useState(firstEx.ja);
  const [exampleReading, setExampleReading] = useState(firstEx.reading);
  const [exampleUz, setExampleUz] = useState(firstEx.uz);
  const [deck, setDeck] = useState(card.deck);
  const [isAiFixing, setIsAiFixing] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleAiRegenerate = async () => {
    if (!kanji.trim()) return;
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Avval Sozlamalarda Gemini API kalitini kiriting.');
      return;
    }

    setIsAiFixing(true);
    try {
      const fixed = await generateSingleCardWithGemini(
        kanji.trim(),
        settings.geminiApiKey,
        settings.geminiModel,
        onModelResolved
      );
      setReading(fixed.reading);
      setMeaning(fixed.meaning);
      setMnemonic(fixed.mnemonic);
      setNote(fixed.note);
      if (fixed.examples[0]) {
        setExampleJa(fixed.examples[0].ja);
        setExampleReading(fixed.examples[0].reading);
        setExampleUz(fixed.examples[0].uz);
      }
      onNotify('success', 'AI o‘qilish, tarjima va tabiiy gapni yangiladi!');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI bilan tekshirib bo‘lmadi.');
    } finally {
      setIsAiFixing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kanji.trim() || !meaning.trim()) return;

    const nextExamples: ExampleSentence[] = exampleJa.trim()
      ? [
          {
            ja: exampleJa.trim(),
            reading: exampleReading.trim(),
            uz: exampleUz.trim(),
          },
          ...initialExamples.slice(1),
        ]
      : [];

    onSave({
      ...card,
      kanji: kanji.trim(),
      reading: reading.trim(),
      meaning: meaning.trim(),
      mnemonic: mnemonic.trim(),
      note: note.trim(),
      examples: nextExamples,
      compounds: encodeExamplesToStorage(nextExamples),
      deck: deck.trim() || 'Umumiy',
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 mac-glass p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-[#f2f2f7] dark:bg-[#1c1f27] border border-black/10 dark:border-white/12 rounded-t-3xl sm:rounded-2xl shadow-2xl"
      >
        <div className="sticky top-0 z-10 mac-glass bg-[#f2f2f7]/90 dark:bg-[#1c1f27]/90 px-5 py-3.5 border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2">
          <h3 className="font-bold text-base">Kartani tahrirlash</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleAiRegenerate()}
              disabled={isAiFixing}
              className="px-3 py-1.5 rounded-lg bg-[#5e5ce6]/14 hover:bg-[#5e5ce6]/22 text-[#5856d6] dark:text-[#8e8cff] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {isAiFixing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              AI bilan tuzatish
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-black/6 dark:bg-white/10 text-[#6e6e73] dark:text-[#9898a6]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3.5">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#242832] border border-black/6 dark:border-white/8 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#6e6e73] dark:text-[#9898a6] mb-1">
                  Kanji / So‘z *
                </label>
                <input
                  value={kanji}
                  onChange={(e) => setKanji(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 font-jp text-lg font-bold focus:outline-none focus:ring-2 focus:ring-[#007aff]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6e6e73] dark:text-[#9898a6] mb-1">
                  Hiragana / Katakana
                </label>
                <input
                  value={reading}
                  onChange={(e) => setReading(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 font-jp text-base focus:outline-none focus:ring-2 focus:ring-[#007aff]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#6e6e73] dark:text-[#9898a6] mb-1">
                  O‘zbekcha ma’nosi *
                </label>
                <input
                  value={meaning}
                  onChange={(e) => setMeaning(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6e6e73] dark:text-[#9898a6] mb-1">
                  Bo‘lim (Deck)
                </label>
                <input
                  value={deck}
                  onChange={(e) => setDeck(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
                />
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#242832] border border-black/6 dark:border-white/8 space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#6e6e73] dark:text-[#9898a6] mb-1">
                Kanji hikoyasi (Mnemonika)
              </label>
              <textarea
                rows={2}
                value={mnemonic}
                onChange={(e) => setMnemonic(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6e6e73] dark:text-[#9898a6] mb-1">
                Farqi / Izoh
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>
          </div>

          {/* Natural Example Sentence (Replaces Jukugo) */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#242832] border border-black/6 dark:border-white/8 space-y-2.5">
            <div className="text-xs font-semibold text-[#007aff] dark:text-[#409cff]">
              Tabiiy gap (Misol)
            </div>
            <input
              value={exampleJa}
              onChange={(e) => setExampleJa(e.target.value)}
              placeholder="Yaponcha gap (masalan: 友達と自由の女神を見に行きました。)"
              className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 font-jp text-sm focus:outline-none focus:ring-2 focus:ring-[#007aff]"
            />
            <input
              value={exampleReading}
              onChange={(e) => setExampleReading(e.target.value)}
              placeholder="Gapning kana o‘qilishi..."
              className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 font-jp text-xs focus:outline-none focus:ring-2 focus:ring-[#007aff]"
            />
            <input
              value={exampleUz}
              onChange={(e) => setExampleUz(e.target.value)}
              placeholder="O‘zbekcha tarjimasi..."
              className="w-full px-3 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#181b22] border border-black/8 dark:border-white/10 text-xs focus:outline-none focus:ring-2 focus:ring-[#007aff]"
            />
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-black/6 dark:bg-white/10 font-semibold text-sm"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white font-semibold text-sm flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Save className="w-4 h-4" />
              Saqlash
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
