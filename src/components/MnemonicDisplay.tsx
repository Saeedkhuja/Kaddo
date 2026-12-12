import { useMemo } from 'react';
import { parseKanjiMnemonics } from '../lib/mnemonic';
import { HighlightText } from './HighlightText';

interface MnemonicDisplayProps {
  kanjiNote?: string;
  uzbMnemonic?: string;
  izoh?: string;
}

/**
 * Displays Kanji mnemonic (separated per-kanji rows), Uzb mnemonic, and Izoh cleanly.
 */
export function MnemonicDisplay({ kanjiNote, uzbMnemonic, izoh }: MnemonicDisplayProps) {
  const parts = useMemo(() => parseKanjiMnemonics(kanjiNote), [kanjiNote]);
  const cleanUzb = (uzbMnemonic || '').trim();
  const cleanIzoh = (izoh || '').trim();

  if (parts.length === 0 && !cleanUzb && !cleanIzoh) return null;

  return (
    <div className="space-y-2.5">
      {parts.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07] space-y-2">
          <span className="block text-[11px] font-semibold text-[#2F6F4E] dark:text-[#52B788]">
            Kanji mnemonic
          </span>

          <div className="space-y-1.5">
            {parts.map((part) => (
              <div
                key={part.id}
                className="flex items-start gap-2.5 px-2.5 py-2 rounded-xl bg-white/80 dark:bg-[#1B1E20] border border-black/[0.05] dark:border-white/[0.06]"
              >
                {part.kanji && (
                  <span className="min-w-[30px] px-1.5 py-0.5 rounded-lg bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] font-jp font-bold text-sm text-center shrink-0">
                    {part.kanji}
                  </span>
                )}
                <p className="text-sm leading-relaxed text-[#141617] dark:text-[#EEF1F2] flex-1">
                  <HighlightText text={part.text} />
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {cleanUzb && (
        <div className="p-3.5 rounded-2xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07]">
          <span className="block text-[11px] font-semibold text-[#C87A2B] dark:text-[#E0A458] mb-1">
            Uzb mnemonic
          </span>
          <p className="text-sm leading-relaxed text-[#141617] dark:text-[#EEF1F2]">
            <HighlightText text={cleanUzb} />
          </p>
        </div>
      )}

      {cleanIzoh && (
        <div className="p-3.5 rounded-2xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07]">
          <span className="block text-[11px] font-semibold text-[#0369A1] dark:text-[#7DD3FC] mb-1">
            Izoh
          </span>
          <p className="text-sm leading-relaxed text-[#141617] dark:text-[#EEF1F2]">
            <HighlightText text={cleanIzoh} />
          </p>
        </div>
      )}
    </div>
  );
}
