import { useRef } from 'react';
import { Highlighter, Plus, X } from 'lucide-react';
import {
  applyHighlightToInput,
  hasHighlightMarkers,
  isHighlightShortcut,
  KanjiMnemonicPart,
} from '../lib/mnemonic';
import { HighlightText } from './HighlightText';

interface KanjiMnemonicEditorProps {
  parts: KanjiMnemonicPart[];
  onChange: (nextParts: KanjiMnemonicPart[]) => void;
  onManualStructureChange?: () => void;
}

export function KanjiMnemonicEditor({
  parts,
  onChange,
  onManualStructureChange,
}: KanjiMnemonicEditorProps) {
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const lastActiveIdRef = useRef<string | null>(null);

  const updateRow = (id: string, patch: Partial<KanjiMnemonicPart>) => {
    onChange(parts.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const addRow = () => {
    onManualStructureChange?.();
    const newId = `kp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onChange([...parts, { id: newId, kanji: '', text: '' }]);
  };

  const removeRow = (id: string) => {
    if (parts.length <= 1) {
      onChange([{ ...parts[0], kanji: '', text: '' }]);
      return;
    }
    onManualStructureChange?.();
    onChange(parts.filter((p) => p.id !== id));
  };

  const applyHighlightOnPart = (partId: string) => {
    const el = textareaRefs.current[partId];
    const part = parts.find((p) => p.id === partId);
    if (!part || !el) return;

    const start = el.selectionStart ?? part.text.length;
    const end = el.selectionEnd ?? part.text.length;
    const { nextValue, nextStart, nextEnd } = applyHighlightToInput(part.text, start, end);
    updateRow(partId, { text: nextValue });

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
    });
  };

  const handleToolbarClick = () => {
    const targetId = lastActiveIdRef.current || parts[0]?.id;
    if (targetId) applyHighlightOnPart(targetId);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold">Kanji mnemonic</label>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleToolbarClick}
          title="Matnni belgilab Ctrl+B bosing"
          className="px-2 py-1 rounded-lg bg-[#E0A458]/15 hover:bg-[#E0A458]/25 text-[#9C6115] dark:text-[#F6C87B] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
        >
          <Highlighter className="w-3 h-3" />
          Ajratish (Ctrl+B)
        </button>
      </div>

      <div className="space-y-2">
        {parts.map((part, idx) => (
          <div key={part.id} className="space-y-1">
            <div className="flex items-start gap-2">
              <input
                value={part.kanji}
                onChange={(e) => {
                  onManualStructureChange?.();
                  updateRow(part.id, { kanji: e.target.value });
                }}
                placeholder={`${idx + 1}`}
                title="Kanji yoki qismi"
                className="w-14 shrink-0 px-2 py-2 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.09] font-jp font-bold text-center text-sm text-[#141617] dark:text-[#EEF1F2] focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
              />

              <textarea
                ref={(node) => {
                  textareaRefs.current[part.id] = node;
                }}
                rows={1}
                value={part.text}
                onFocus={() => {
                  lastActiveIdRef.current = part.id;
                }}
                onChange={(e) => updateRow(part.id, { text: e.target.value })}
                onKeyDown={(e) => {
                  if (isHighlightShortcut(e)) {
                    e.preventDefault();
                    applyHighlightOnPart(part.id);
                  }
                }}
                placeholder={
                  part.kanji
                    ? `«${part.kanji}» uchun mnemonika...`
                    : 'Kanji shakli yoki qismlari...'
                }
                className="flex-1 min-h-[38px] px-3 py-2 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.09] text-sm text-[#141617] dark:text-[#EEF1F2] placeholder:text-[#5F676B]/70 dark:placeholder:text-[#8B9498]/70 focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788] resize-y"
              />

              {(parts.length > 1 || part.kanji || part.text) && (
                <button
                  type="button"
                  onClick={() => removeRow(part.id)}
                  className="w-8 h-[38px] rounded-xl bg-black/[0.04] dark:bg-white/[0.06] hover:text-[#c93b32] flex items-center justify-center shrink-0 text-[#5F676B] dark:text-[#8B9498]"
                  title="O‘chirish"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {hasHighlightMarkers(part.text) && (
              <div className="ml-16 px-2.5 py-1 rounded-lg bg-[#E0A458]/[0.08] border border-[#E0A458]/20 text-xs text-[#141617] dark:text-[#EEF1F2]">
                <HighlightText text={part.text} />
              </div>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addRow}
        className="text-xs font-medium text-[#2F6F4E] dark:text-[#52B788] hover:underline inline-flex items-center gap-1"
      >
        <Plus className="w-3.5 h-3.5" />
        Yana kanji qismi qo‘shish
      </button>
    </div>
  );
}
