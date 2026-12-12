import { FormEvent, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import {
  extractKanjiChars,
  getUniqueDecks,
  KanjiMnemonicPart,
  serializeKanjiMnemonics,
} from '../lib/mnemonic';
import { createUuid, normalizeCard, withCardIzoh } from '../lib/storage';
import { Card } from '../types';
import { DeckPicker } from './DeckPicker';
import { KanjiMnemonicEditor } from './KanjiMnemonicEditor';
import { UzbMnemonicInput } from './UzbMnemonicInput';

interface AddWordsTabProps {
  existingCards: Card[];
  onAddCard: (card: Card) => void;
  onGoToTest: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function makeEmptyPart(kanji = '', text = ''): KanjiMnemonicPart {
  return {
    id: `kp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kanji,
    text,
  };
}

export function AddWordsTab({
  existingCards,
  onAddCard,
  onGoToTest,
  onNotify,
}: AddWordsTabProps) {
  const existingDecks = useMemo(() => getUniqueDecks(existingCards), [existingCards]);

  const [deck, setDeck] = useState('Asosiy');
  const [kanji, setKanji] = useState('');
  const [kanjiParts, setKanjiParts] = useState<KanjiMnemonicPart[]>(() => [makeEmptyPart()]);
  const [manualStructure, setManualStructure] = useState(false);
  const [kana, setKana] = useState('');
  const [uzbMnemonic, setUzbMnemonic] = useState('');
  const [uzbMeaning, setUzbMeaning] = useState('');
  const [izoh, setIzoh] = useState('');
  const [addedSessionCount, setAddedSessionCount] = useState(0);

  const kanjiInputRef = useRef<HTMLInputElement | null>(null);

  const isDuplicateKanji = useMemo(() => {
    const trimmed = kanji.trim().toLowerCase();
    if (!trimmed) return false;
    return existingCards.some((c) => c.kanji.trim().toLowerCase() === trimmed);
  }, [kanji, existingCards]);

  const handleKanjiChange = (nextValue: string) => {
    setKanji(nextValue);
    if (manualStructure) return;

    const chars = extractKanjiChars(nextValue);
    if (chars.length === 0) {
      setKanjiParts((prev) => [makeEmptyPart('', prev[0]?.text || '')]);
      return;
    }

    setKanjiParts((prev) => {
      const existingByKanji = new Map(
        prev.filter((p) => p.kanji).map((p) => [p.kanji, p.text])
      );
      return chars.map((ch, idx) =>
        makeEmptyPart(
          ch,
          existingByKanji.get(ch) ?? (idx === 0 && !prev[0]?.kanji ? prev[0]?.text || '' : '')
        )
      );
    });
  };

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
      note: serializeKanjiMnemonics(kanjiParts),
      reading: kana.trim(),
      mnemonic: uzbMnemonic.trim(),
      meaning: m,
      deck: deck.trim() || 'Asosiy',
      status: 'new',
      interval: 0,
      easeFactor: 1.8,
      repetitions: 0,
      lapses: 0,
      nextReview: now,
      lastReviewed: null,
      createdAt: now,
      updatedAt: now,
      compounds: withCardIzoh([], izoh),
    });

    onAddCard(newCard);
    setKanji('');
    setKanjiParts([makeEmptyPart()]);
    setManualStructure(false);
    setKana('');
    setUzbMnemonic('');
    setUzbMeaning('');
    setIzoh('');
    setAddedSessionCount((c) => c + 1);
    onNotify('success', `«${k}» (${newCard.deck}) kartasi qo‘shildi.`);
    kanjiInputRef.current?.focus();
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.09] text-sm text-[#141617] dark:text-[#EEF1F2] placeholder:text-[#5F676B]/70 dark:placeholder:text-[#8B9498]/70 focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788] transition-shadow';

  return (
    <div className="max-w-xl mx-auto">
      <div className="app-card rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-5">
          <h1 className="text-lg font-bold tracking-tight">Karta qo‘shish</h1>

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
          {/* Deck */}
          <DeckPicker decks={existingDecks} value={deck} onChange={setDeck} />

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
              onChange={(e) => handleKanjiChange(e.target.value)}
              placeholder="Masalan: 火山 yoki 食べる"
              className={`${inputClass} font-jp text-lg font-bold`}
            />
          </div>

          {/* 2. Kanji mnemonic */}
          <KanjiMnemonicEditor
            parts={kanjiParts}
            onChange={setKanjiParts}
            onManualStructureChange={() => setManualStructure(true)}
          />

          {/* 3. Kana */}
          <div>
            <label htmlFor="card-kana" className="block text-xs font-semibold mb-1.5">
              Kana
            </label>
            <input
              id="card-kana"
              value={kana}
              onChange={(e) => setKana(e.target.value)}
              placeholder="Masalan: かざん yoki たべる"
              className={`${inputClass} font-jp`}
            />
          </div>

          {/* 4. Uzb mnemonic */}
          <UzbMnemonicInput value={uzbMnemonic} onChange={setUzbMnemonic} />

          {/* 5. Uzb tarjima */}
          <div>
            <label htmlFor="card-uzb-tarjima" className="block text-xs font-semibold mb-1.5">
              Uzb tarjima <span className="text-[#c93b32]">*</span>
            </label>
            <input
              id="card-uzb-tarjima"
              value={uzbMeaning}
              onChange={(e) => setUzbMeaning(e.target.value)}
              placeholder="Masalan: vulqon yoki yemoq"
              className={inputClass}
            />
          </div>

          {/* 6. Izoh */}
          <UzbMnemonicInput
            id="card-izoh"
            label="Izoh"
            value={izoh}
            onChange={setIzoh}
            placeholder="O‘xshash iboralar, so‘zning boshqa ma’nolari..."
          />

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
