export interface KanjiMnemonicPart {
  id: string;
  kanji: string;
  text: string;
}

const KANJI_CHAR_REGEX = /[\u4E00-\u9FAF\u3400-\u4DBF]/g;

/**
 * Extracts Kanji characters in order of appearance from a Japanese word.
 */
export function extractKanjiChars(word: string): string[] {
  const matches = word.match(KANJI_CHAR_REGEX);
  if (!matches) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const ch of matches) {
    if (!seen.has(ch)) {
      seen.add(ch);
      result.push(ch);
    }
  }
  return result;
}

function makePartId(idx: number): string {
  return `kp-${idx}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Parses stored card.note into structured Kanji mnemonic rows.
 * Supports JSON structured format and legacy plain/multi-line notes.
 */
export function parseKanjiMnemonics(raw?: string | null): KanjiMnemonicPart[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const items: KanjiMnemonicPart[] = [];
        parsed.forEach((entry, idx) => {
          if (entry && typeof entry === 'object') {
            const kanji = String(entry.kanji ?? entry.k ?? '').trim();
            const text = String(entry.text ?? entry.t ?? '').trim();
            if (kanji || text) {
              items.push({ id: makePartId(idx), kanji, text });
            }
          }
        });
        if (items.length > 0) return items;
      }
    } catch {
      // fallback to plain-line parsing
    }
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const match = line.match(/^([^\s:：—-]{1,4})\s*[:：—-]\s*(.+)$/);
      if (match) {
        return {
          id: makePartId(idx),
          kanji: match[1].trim(),
          text: match[2].trim(),
        };
      }
      return {
        id: makePartId(idx),
        kanji: '',
        text: line,
      };
    });
}

/**
 * Serializes Kanji mnemonic parts into card.note string cleanly.
 */
export function serializeKanjiMnemonics(parts: Array<{ kanji: string; text: string }>): string {
  const clean = parts
    .map((p) => ({
      kanji: p.kanji.trim(),
      text: p.text.trim(),
    }))
    .filter((p) => p.text.length > 0);

  if (clean.length === 0) return '';
  return JSON.stringify(clean);
}

/**
 * Wraps or unwraps selected text with `==...==` highlight markers.
 * If nothing is selected, inserts `====` with cursor inside.
 */
export function applyHighlightToInput(
  value: string,
  selectionStart: number,
  selectionEnd: number
): { nextValue: string; nextStart: number; nextEnd: number } {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));

  if (start === end) {
    // If cursor is right before closing '==' -> jump out or cancel empty markers
    if (value.slice(start, start + 2) === '==') {
      if (value.slice(Math.max(0, start - 2), start) === '==') {
        const nextValue = `${value.slice(0, start - 2)}${value.slice(start + 2)}`;
        return {
          nextValue,
          nextStart: start - 2,
          nextEnd: start - 2,
        };
      }
      return {
        nextValue: value,
        nextStart: start + 2,
        nextEnd: start + 2,
      };
    }

    const nextValue = `${value.slice(0, start)}====${value.slice(end)}`;
    return {
      nextValue,
      nextStart: start + 2,
      nextEnd: start + 2,
    };
  }

  const selected = value.slice(start, end);
  // Toggle off if selection itself is wrapped with ==...==
  if (selected.startsWith('==') && selected.endsWith('==') && selected.length >= 4) {
    const unwrapped = selected.slice(2, -2);
    return {
      nextValue: `${value.slice(0, start)}${unwrapped}${value.slice(end)}`,
      nextStart: start,
      nextEnd: start + unwrapped.length,
    };
  }

  // Toggle off if immediately surrounded by == and ==
  if (value.slice(Math.max(0, start - 2), start) === '==' && value.slice(end, end + 2) === '==') {
    const nextValue = `${value.slice(0, start - 2)}${selected}${value.slice(end + 2)}`;
    return {
      nextValue,
      nextStart: start - 2,
      nextEnd: end - 2,
    };
  }

  const nextValue = `${value.slice(0, start)}==${selected}==${value.slice(end)}`;
  return {
    nextValue,
    nextStart: start + 2,
    nextEnd: end + 2,
  };
}

export function isHighlightShortcut(e: {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  key: string;
}): boolean {
  const key = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.altKey && key === 'b') return true;
  if (mod && e.shiftKey && !e.altKey && key === 'h') return true;
  if (e.altKey && !mod && key === 'h') return true;
  return false;
}

export function getUniqueDecks(cards: ReadonlyArray<{ deck?: string }>): string[] {
  const set = new Set<string>();
  for (const c of cards) {
    const d = (c.deck || '').trim();
    if (d) set.add(d);
  }
  if (!set.has('Asosiy')) set.add('Asosiy');
  return Array.from(set).sort((a, b) => {
    if (a === 'Asosiy') return -1;
    if (b === 'Asosiy') return 1;
    return a.localeCompare(b);
  });
}

export function hasHighlightMarkers(text: string): boolean {
  return /==[^=\n]+==/.test(text);
}
