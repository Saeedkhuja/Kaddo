import { FormEvent, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { createUuid, normalizeCard } from '../lib/storage';
import { Card } from '../types';

interface AddWordsTabProps {
  existingCards: Card[];
  onAddCard: (card: Card) => void;
  onGoToTest: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AddWordsTab({
  existingCards,
  onAddCard,
  onGoToTest,
  onNotify,
}: AddWordsTabProps) {
  const [kanji, setKanji] = useState('');
  const [kanjiMnemonic, setKanjiMnemonic] = useState('');
  const [kana, setKana] = useState('');
  const [uzbMnemonic, setUzbMnemonic] = useState('');
  const [uzbMeaning, setUzbMeaning] = useState('');
  const [addedSessionCount, setAddedSessionCount] = useState(0);

  const kanjiInputRef = useRef<HTMLInputElement | null>(null);

  const isDuplicateKanji = useMemo(() => {
    const trimmed = kanji.trim().toLowerCase();
    if (!trimmed) return false;
    return existingCards.some((c) => c.kanji.trim().toLowerCase() === trimmed);
  }, [kanji, existingCards]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const k = kanji.trim();
    const m = uzbMeaning.trim();

    if (!k || !m) {
      onNotify('error', 'Kamida Kanji va Uzb tarjima maydonini to‘ldiring.');
      return;
    }

    const now = new Date().toISOString();
    const newCard = normalizeCard({
      id: createUuid(),
      kanji: k,
      note: kanjiMnemonic.trim(),
      reading: kana.trim(),
      mnemonic: uzbMnemonic.trim(),
      meaning: m,
      deck: 'Asosiy',
      status: 'new',
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
      lapses: 0,
      nextReview: now,
      lastReviewed: null,
      createdAt: now,
      updatedAt: now,
      compounds: [],
    });

    onAddCard(newCard);
    setKanji('');
    setKanjiMnemonic('');
    setKana('');
    setUzbMnemonic('');
    setUzbMeaning('');
    setAddedSessionCount((c) => c + 1);
    onNotify('success', `«${k}» kartasi qo‘shildi.`);
    kanjiInputRef.current?.focus();
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.09] text-sm text-[#141617] dark:text-[#EEF1F2] placeholder:text-[#5F676B]/70 dark:placeholder:text-[#8B9498]/70 focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788] transition-shadow';

  return (
    <div className="max-w-xl mx-auto">
      <div className="app-card rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Karta qo‘shish</h1>
            <p className="text-xs text-[#5F676B] dark:text-[#8B9498]">
              Kartangiz ma’lumotlarini kiriting
            </p>
          </div>

          <div className="flex items-center gap-2">
            {addedSessionCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2F6F4E]/15 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] text-xs font-semibold">
                <Check className="w-3.5 h-3.5" />+{addedSessionCount}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-black/[0.05] dark:bg-white/[0.07] text-xs font-medium text-[#5F676B] dark:text-[#8B9498]">
              Jami: {existingCards.length}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Kanji */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="card-kanji" className="text-xs font-semibold">
                Kanji <span className="text-[#c93b32]">*</span>
              </label>
              {isDuplicateKanji && (
                <span className="text-[11px] font-medium text-[#d48b3b]">
                  Bu kanji ro‘yxatda mavjud
                </span>
              )}
            </div>
            <input
              ref={kanjiInputRef}
              id="card-kanji"
              autoFocus
              value={kanji}
              onChange={(e) => setKanji(e.target.value)}
              placeholder="Masalan: 火 yoki 食べる"
              className={`${inputClass} font-jp text-lg font-bold`}
            />
          </div>

          {/* 2. Kanji mnemonic */}
          <div>
            <label htmlFor="card-kanji-mnemonic" className="block text-xs font-semibold mb-1.5">
              Kanji mnemonic
            </label>
            <textarea
              id="card-kanji-mnemonic"
              rows={2}
              value={kanjiMnemonic}
              onChange={(e) => setKanjiMnemonic(e.target.value)}
              placeholder="Kanji shakli yoki qismlari..."
              className={inputClass}
            />
          </div>

          {/* 3. Kana */}
          <div>
            <label htmlFor="card-kana" className="block text-xs font-semibold mb-1.5">
              Kana
            </label>
            <input
              id="card-kana"
              value={kana}
              onChange={(e) => setKana(e.target.value)}
              placeholder="Masalan: ひ yoki たべる"
              className={`${inputClass} font-jp`}
            />
          </div>

          {/* 4. Uzb mnemonic */}
          <div>
            <label htmlFor="card-uzb-mnemonic" className="block text-xs font-semibold mb-1.5">
              Uzb mnemonic
            </label>
            <textarea
              id="card-uzb-mnemonic"
              rows={2}
              value={uzbMnemonic}
              onChange={(e) => setUzbMnemonic(e.target.value)}
              placeholder="O‘zbekcha eslab qolish hikoyasi..."
              className={inputClass}
            />
          </div>

          {/* 5. Uzb tarjima */}
          <div>
            <label htmlFor="card-uzb-tarjima" className="block text-xs font-semibold mb-1.5">
              Uzb tarjima <span className="text-[#c93b32]">*</span>
            </label>
            <input
              id="card-uzb-tarjima"
              value={uzbMeaning}
              onChange={(e) => setUzbMeaning(e.target.value)}
              placeholder="Masalan: olov yoki yemoq"
              className={inputClass}
            />
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
            <button
              type="submit"
              className="flex-1 py-3 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
            >
              <Plus className="w-4 h-4" />
              Saqlash
            </button>

            {existingCards.length > 0 && (
              <button
                type="button"
                onClick={onGoToTest}
                className="px-4 py-3 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.07] dark:hover:bg-white/[0.12] font-medium text-sm flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Testga o‘tish</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
