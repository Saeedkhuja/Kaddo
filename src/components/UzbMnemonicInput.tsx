import { useRef } from 'react';
import { Highlighter } from 'lucide-react';
import {
  applyHighlightToInput,
  hasHighlightMarkers,
  isHighlightShortcut,
} from '../lib/mnemonic';
import { HighlightText } from './HighlightText';

interface UzbMnemonicInputProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}

export function UzbMnemonicInput({
  id = 'card-uzb-mnemonic',
  value,
  onChange,
  placeholder = 'O‘zbekcha eslab qolish hikoyasi...',
}: UzbMnemonicInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleHighlight = () => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const { nextValue, nextStart, nextEnd } = applyHighlightToInput(value, start, end);
    onChange(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold">
          Uzb mnemonic
        </label>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleHighlight}
          title="Matnni belgilab Ctrl+B bosing"
          className="px-2 py-1 rounded-lg bg-[#E0A458]/15 hover:bg-[#E0A458]/25 text-[#9C6115] dark:text-[#F6C87B] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
        >
          <Highlighter className="w-3 h-3" />
          Ajratish (Ctrl+B)
        </button>
      </div>

      <textarea
        ref={textareaRef}
        id={id}
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (isHighlightShortcut(e)) {
            e.preventDefault();
            handleHighlight();
          }
        }}
        placeholder={placeholder}
        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.09] text-sm text-[#141617] dark:text-[#EEF1F2] placeholder:text-[#5F676B]/70 dark:placeholder:text-[#8B9498]/70 focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788] transition-shadow"
      />

      {hasHighlightMarkers(value) && (
        <div className="px-3 py-1.5 rounded-xl bg-[#E0A458]/[0.08] border border-[#E0A458]/20 text-xs text-[#141617] dark:text-[#EEF1F2]">
          <HighlightText text={value} />
        </div>
      )}
    </div>
  );
}
