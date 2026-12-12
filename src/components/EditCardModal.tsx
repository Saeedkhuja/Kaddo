import { FormEvent, useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import {
  extractKanjiChars,
  KanjiMnemonicPart,
  parseKanjiMnemonics,
  serializeKanjiMnemonics,
} from '../lib/mnemonic';
import { getCardIzoh, withCardIzoh } from '../lib/storage';
import { Card } from '../types';
import { DeckPicker } from './DeckPicker';
import { KanjiMnemonicEditor } from './KanjiMnemonicEditor';
import { UzbMnemonicInput } from './UzbMnemonicInput';

interface EditCardModalProps {
  card: Card;
  existingDecks: string[];
  onSave: (updated: Card) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onClose: () => void;
}

function initialPartsForCard(card: Card): KanjiMnemonicPart[] {
  const parsed = parseKanjiMnemonics(card.note);
  if (parsed.length > 0) return parsed;
  const chars = extractKanjiChars(card.kanji);
  if (chars.length > 0) {
    return chars.map((ch, idx) => ({ id: `init-${idx}`, kanji: ch, text: '' }));
  }
  return [{ id: 'init-0', kanji: '', text: '' }];
}

export function EditCardModal({
  card,
  existingDecks,
  onSave,
  onNotify,
  onClose,
}: EditCardModalProps) {
  const [deck, setDeck] = useState(card.deck || 'Asosiy');
  const [kanji, setKanji] = useState(card.kanji);
  const [kanjiParts, setKanjiParts] = useState<KanjiMnemonicPart[]>(() =>
    initialPartsForCard(card)
  );
  const [kana, setKana] = useState(card.reading);
  const [uzbMnemonic, setUzbMnemonic] = useState(card.mnemonic || '');
  const [uzbMeaning, setUzbMeaning] = useState(card.meaning);
  const [izoh, setIzoh] = useState(() => getCardIzoh(card));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!kanji.trim() || !uzbMeaning.trim()) {
      onNotify('error', 'Kanji va Uzb tarjima bo‘sh bo‘lmasligi kerak.');
      return;
    }

    onSave({
      ...card,
      deck: deck.trim() || 'Asosiy',
      kanji: kanji.trim(),
      note: serializeKanjiMnemonics(kanjiParts),
      reading: kana.trim(),
      mnemonic: uzbMnemonic.trim(),
      meaning: uzbMeaning.trim(),
      compounds: withCardIzoh(card.compounds, izoh),
      updatedAt: new Date().toISOString(),
    });
    onNotify('success', 'Karta yangilandi.');
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.09] text-sm text-[#141617] dark:text-[#EEF1F2] focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 app-glass sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1B1E20] border border-black/10 dark:border-white/10 shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 dark:bg-[#1B1E20]/95 app-glass border-b border-black/[0.06] dark:border-white/[0.08]">
          <h2 className="font-bold text-base">Kartani tahrirlash</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/[0.08] flex items-center justify-center"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <DeckPicker decks={existingDecks} value={deck} onChange={setDeck} />

          <div>
            <label className="block text-xs font-semibold mb-1">
              Kanji <span className="text-[#c93b32]">*</span>
            </label>
            <input
              value={kanji}
              onChange={(e) => setKanji(e.target.value)}
              className={`${inputClass} font-jp text-lg font-bold`}
            />
          </div>

          <KanjiMnemonicEditor parts={kanjiParts} onChange={setKanjiParts} />

          <div>
            <label className="block text-xs font-semibold mb-1">Kana</label>
            <input
              value={kana}
              onChange={(e) => setKana(e.target.value)}
              className={`${inputClass} font-jp`}
            />
          </div>

          <UzbMnemonicInput
            id="edit-uzb-mnemonic"
            value={uzbMnemonic}
            onChange={setUzbMnemonic}
          />

          <div>
            <label className="block text-xs font-semibold mb-1">
              Uzb tarjima <span className="text-[#c93b32]">*</span>
            </label>
            <input
              value={uzbMeaning}
              onChange={(e) => setUzbMeaning(e.target.value)}
              className={inputClass}
            />
          </div>

          <UzbMnemonicInput
            id="edit-izoh"
            label="Izoh"
            value={izoh}
            onChange={setIzoh}
            placeholder="O‘xshash iboralar, so‘zning boshqa ma’nolari..."
          />

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] font-semibold text-sm"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-bold text-sm flex items-center justify-center gap-1.5"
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
