import { useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  applyHighlightToInput,
  hasHighlightMarkers,
  HighlightMarker,
  matchHighlightShortcut,
} from '../lib/mnemonic';
import { HighlightButtons, HighlightText } from './HighlightText';

interface UzbMnemonicInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}

export function UzbMnemonicInput({
  id = 'card-uzb-mnemonic',
  label = 'Uzb mnemonic',
  value,
  onChange,
  placeholder = 'O‘zbekcha eslab qolish hikoyasi...',
}: UzbMnemonicInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleHighlight = (marker: HighlightMarker) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const { nextValue, nextStart, nextEnd } = applyHighlightToInput(value, start, end, marker);
    flushSync(() => {
      onChange(nextValue);
    });
    el.focus();
    el.setSelectionRange(nextStart, nextEnd);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold">
          {label}
        </label>
        <HighlightButtons onHighlight={handleHighlight} />
      </div>

      <textarea
        ref={textareaRef}
        id={id}
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          const marker = matchHighlightShortcut(e);
          if (marker) {
            e.preventDefault();
            handleHighlight(marker);
          }
        }}
        placeholder={placeholder}
        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.09] text-sm text-[#141617] dark:text-[#EEF1F2] placeholder:text-[#5F676B]/70 dark:placeholder:text-[#8B9498]/70 focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788] transition-shadow"
      />

      {hasHighlightMarkers(value) && (
        <div className="px-3 py-1.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.07] text-xs text-[#141617] dark:text-[#EEF1F2]">
          <HighlightText text={value} />
        </div>
      )}
    </div>
  );
}
