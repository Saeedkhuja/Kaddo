import { Fragment } from 'react';

interface HighlightTextProps {
  text: string;
  className?: string;
}

/**
 * Renders inline ==highlighted== segments clearly inside mnemonic blocks.
 */
export function HighlightText({ text, className = '' }: HighlightTextProps) {
  if (!text) return null;

  const segments = text.split(/(==[^=\n]+==)/g);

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
        return <Fragment key={idx}>{seg}</Fragment>;
      })}
    </span>
  );
}
