import { Fragment } from 'react';
import { HighlightMarker } from '../lib/mnemonic';

interface HighlightTextProps {
  text: string;
  className?: string;
}

/**
 * Renders inline ==amber== and @@blue@@ highlights clearly inside mnemonic/note blocks.
 */
export function HighlightText({ text, className = '' }: HighlightTextProps) {
  if (!text) return null;

  const segments = text.split(/(==[^=\n]+==|@@[^@\n]+@@)/g);

  return (
    <span className={`whitespace-pre-line ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.startsWith('==') && seg.endsWith('==') && seg.length > 4) {
          return (
            <mark
              key={idx}
              className="px-1 py-0.5 rounded bg-[#E0A458]/30 dark:bg-[#E0A458]/25 text-[#6D3E08] dark:text-[#F6C87B] font-semibold"
            >
              {seg.slice(2, -2)}
            </mark>
          );
        }
        if (seg.startsWith('@@') && seg.endsWith('@@') && seg.length > 4) {
          return (
            <mark
              key={idx}
              className="px-1 py-0.5 rounded bg-[#0EA5E9]/20 dark:bg-[#38BDF8]/25 text-[#0369A1] dark:text-[#7DD3FC] font-semibold"
            >
              {seg.slice(2, -2)}
            </mark>
          );
        }
        return <Fragment key={idx}>{seg}</Fragment>;
      })}
    </span>
  );
}

interface HighlightButtonsProps {
  onHighlight: (marker: HighlightMarker) => void;
}

/**
 * Compact dual-color highlight controls (Ctrl+B amber, Ctrl+I blue).
 */
export function HighlightButtons({ onHighlight }: HighlightButtonsProps) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onHighlight('==')}
        title="Sariq ajratish (Ctrl+B)"
        className="px-2 py-0.5 rounded-lg bg-[#E0A458]/15 hover:bg-[#E0A458]/25 text-[#9C6115] dark:text-[#F6C87B] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-[#E0A458]" />
        Ctrl+B
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onHighlight('@@')}
        title="Ko‘k ajratish (Ctrl+I)"
        className="px-2 py-0.5 rounded-lg bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 text-[#0369A1] dark:text-[#7DD3FC] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
      >
        <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
        Ctrl+I
      </button>
    </div>
  );
}
