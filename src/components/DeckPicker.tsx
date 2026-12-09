import { useState } from 'react';
import { Folder, Plus, X } from 'lucide-react';

interface DeckPickerProps {
  decks: string[];
  value: string;
  onChange: (deck: string) => void;
}

export function DeckPicker({ decks, value, onChange }: DeckPickerProps) {
  const [creating, setCreating] = useState(false);
  const [customName, setCustomName] = useState('');

  const allOptions = value && !decks.includes(value) ? [...decks, value] : decks;

  const confirmCustom = () => {
    const clean = customName.trim();
    if (clean) {
      onChange(clean);
    }
    setCustomName('');
    setCreating(false);
  };

  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-xs font-semibold">
        <Folder className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
        <span>Deck</span>
      </label>

      <div className="flex flex-wrap items-center gap-1.5">
        {allOptions.map((deckName) => {
          const active = value === deckName;
          return (
            <button
              key={deckName}
              type="button"
              onClick={() => onChange(deckName)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                active
                  ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617] border-transparent'
                  : 'bg-[#F5F6F7] dark:bg-[#101213] border-black/[0.08] dark:border-white/[0.09] text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2]'
              }`}
            >
              {deckName}
            </button>
          );
        })}

        {creating ? (
          <div className="inline-flex items-center gap-1">
            <input
              autoFocus
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  confirmCustom();
                } else if (e.key === 'Escape') {
                  setCreating(false);
                  setCustomName('');
                }
              }}
              placeholder="Yangi deck nomi..."
              className="w-32 px-2.5 py-1 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-[#2F6F4E] dark:border-[#52B788] text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={confirmCustom}
              className="px-2.5 py-1 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617] text-xs font-semibold"
            >
              Qo‘shish
            </button>
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setCustomName('');
              }}
              className="w-6 h-6 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] flex items-center justify-center text-[#5F676B] dark:text-[#8B9498]"
              aria-label="Bekor qilish"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="px-2.5 py-1.5 rounded-xl border border-dashed border-black/15 dark:border-white/15 text-xs font-medium text-[#5F676B] dark:text-[#8B9498] hover:text-[#2F6F4E] dark:hover:text-[#52B788] inline-flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Yangi deck
          </button>
        )}
      </div>
    </div>
  );
}
