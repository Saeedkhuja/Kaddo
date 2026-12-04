export interface DuplicateEntry {
  word: string;
  count: number;
}

export interface ParsedVocabularyResult {
  lesson: string;
  lessonNumber: number | null;
  headerRemoved: string | null;
  words: string[];
  duplicates: DuplicateEntry[];
  duplicateCount: number;
  batches: string[][];
}

export const IMPORT_BATCH_SIZE = 10;

function toHalfWidthDigits(input: string): string {
  return input.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function parseKanjiNumeral(raw: string): number | null {
  const map: Record<string, number> = {
    '一': 1,
    '二': 2,
    '三': 3,
    '四': 4,
    '五': 5,
    '六': 6,
    '七': 7,
    '八': 8,
    '九': 9,
  };
  const clean = raw.trim();
  if (!clean) return null;
  if (clean === '十') return 10;
  if (clean.includes('十')) {
    const [tensPart, onesPart] = clean.split('十');
    const tens = tensPart ? map[tensPart] ?? 0 : 1;
    const ones = onesPart ? map[onesPart] ?? 0 : 0;
    const total = tens * 10 + ones;
    return total > 0 ? total : null;
  }
  let acc = 0;
  for (const ch of clean) {
    if (map[ch] === undefined) return null;
    acc = acc * 10 + map[ch];
  }
  return acc > 0 ? acc : null;
}

export function extractLessonFromHeader(headerText: string): {
  lesson: string;
  lessonNumber: number | null;
} {
  const normalized = toHalfWidthDigits(headerText);

  // Match e.g. 第一1課, 第12課, 12課
  const jpDigitMatch = normalized.match(/(\d+)\s*課/);
  if (jpDigitMatch) {
    const num = Number(jpDigitMatch[1]);
    if (Number.isFinite(num) && num > 0) {
      return { lesson: String(num), lessonNumber: num };
    }
  }

  // Match e.g. Lesson 3, Unit 4, Dars 2, 2-dars
  const wordNumMatch =
    normalized.match(/(?:lesson|unit|dars|bo[‘'ʻ`]?lim)\s*[-:#]?\s*(\d+)/i) ||
    normalized.match(/(\d+)\s*-?\s*(?:dars|lesson|unit)/i);
  if (wordNumMatch) {
    const num = Number(wordNumMatch[1]);
    if (Number.isFinite(num) && num > 0) {
      return { lesson: String(num), lessonNumber: num };
    }
  }

  // Match pure kanji numerals like 第一課, 第十二課
  const kanjiMatch = normalized.match(/第\s*([一二三四五六七八九十]+)\s*課/);
  if (kanjiMatch) {
    const num = parseKanjiNumeral(kanjiMatch[1]);
    if (num !== null) {
      return { lesson: String(num), lessonNumber: num };
    }
  }

  // Fallback: any standalone number in header
  const anyNum = normalized.match(/(\d+)/);
  if (anyNum) {
    const num = Number(anyNum[1]);
    if (Number.isFinite(num) && num > 0) {
      return { lesson: String(num), lessonNumber: num };
    }
  }

  return { lesson: 'Umumiy', lessonNumber: null };
}

function isStandaloneHeaderLine(line: string): boolean {
  const trimmed = toHalfWidthDigits(line).trim();
  if (!trimmed) return false;
  // If it already contains vocabulary separators with multiple items, it's not a standalone header
  if (/[,、。]/.test(trimmed) && !/[:：]/.test(trimmed)) return false;

  if (/[:：]\s*$/.test(trimmed)) return true;

  return /^(?:第[一二三四五六七八九十百0-9]+課|lesson\s*\d+|unit\s*\d+|\d+\s*-?\s*dars)/i.test(
    trimmed
  );
}

export function chunkWords(words: string[], batchSize = IMPORT_BATCH_SIZE): string[][] {
  const batches: string[][] = [];
  for (let i = 0; i < words.length; i += batchSize) {
    batches.push(words.slice(i, i + batchSize));
  }
  return batches;
}

/**
 * Pure local JavaScript parser: extracts lesson metadata from header, cleans punctuation
 * and separators (, 、 newline 。 .), trims, removes blanks, detects duplicates, and preserves order.
 */
export function parseVocabularyInput(
  rawText: string,
  batchSize = IMPORT_BATCH_SIZE
): ParsedVocabularyResult {
  const lines = (rawText || '').split(/\r?\n/);
  const headerSegments: string[] = [];
  const bodyLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Handle inline prefix header like "第一1課の言葉提出: 完了, 手続き"
    const colonMatch = trimmed.match(/^([^,、。.\n]{1,60}?)[:：]\s*(.*)$/);
    if (colonMatch) {
      const headerCandidate = colonMatch[1].trim();
      const remainder = colonMatch[2].trim();
      if (
        i === 0 ||
        /課|言葉|lesson|dars|unit|so[‘'ʻ`]?z|ro[‘'ʻ`]?yxat/i.test(headerCandidate) ||
        remainder.length === 0
      ) {
        headerSegments.push(headerCandidate);
        if (remainder) {
          bodyLines.push(remainder);
        }
        continue;
      }
    }

    if (bodyLines.length === 0 && isStandaloneHeaderLine(trimmed)) {
      headerSegments.push(trimmed);
      continue;
    }

    bodyLines.push(trimmed);
  }

  const headerCombined = headerSegments.join(' ').trim();
  const { lesson, lessonNumber } = headerCombined
    ? extractLessonFromHeader(headerCombined)
    : { lesson: 'Umumiy', lessonNumber: null };

  const cleanedBody = bodyLines.join('\n');
  const rawTokens = cleanedBody.split(/[,、\r\n。.]+/);

  const words: string[] = [];
  const seenCount = new Map<string, number>();

  for (const token of rawTokens) {
    const w = token.trim();
    if (!w) continue;
    const prev = seenCount.get(w) || 0;
    seenCount.set(w, prev + 1);
    if (prev === 0) {
      words.push(w);
    }
  }

  const duplicates: DuplicateEntry[] = [];
  let duplicateCount = 0;
  for (const [word, count] of seenCount.entries()) {
    if (count > 1) {
      duplicates.push({ word, count });
      duplicateCount += count - 1;
    }
  }

  return {
    lesson,
    lessonNumber,
    headerRemoved: headerCombined || null,
    words,
    duplicates,
    duplicateCount,
    batches: chunkWords(words, batchSize),
  };
}
