import type {
  Card,
  StudyCardRecord,
  StudyCardType,
  VocabularyItem,
} from '../types.ts';

function deterministicUuidFromSeed(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (ch + (i << 3)), 0x27d4eb2f) >>> 0;
  }
  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');
  const p3 = '4' + hex.slice(13, 16);
  const v4 = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  const p4 = v4 + hex.slice(17, 20);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${p3}-${p4}-${hex.slice(20, 32)}`;
}

export function buildClozeSentence(exampleJapanese: string, word: string): string {
  const sentence = (exampleJapanese || '').trim();
  const target = (word || '').trim();
  if (!sentence) return '＿＿＿＿';
  if (!target) return sentence;

  if (sentence.includes(target)) {
    return sentence.split(target).join('＿＿＿＿');
  }

  // Try kanji stem match when verb/adjective is conjugated (e.g. 預かる -> 預かります)
  const kanjiPrefixMatch = target.match(/^([\u4e00-\u9faf]{1,6})/);
  if (kanjiPrefixMatch) {
    const prefix = kanjiPrefixMatch[1];
    if (sentence.includes(prefix)) {
      return sentence.split(prefix).join('＿＿＿＿');
    }
  }

  return `${sentence}（＿＿＿＿）`;
}

export const ALL_STUDY_CARD_TYPES: StudyCardType[] = [
  'kanji_to_kana_meaning',
  'kanji_to_parts_assoc',
  'kana_to_kanji_meaning',
  'kana_meaning_to_kanji',
  'kana_meaning_to_writing',
  'example_cloze',
];

/**
 * Generates all 6 local study cards for a confirmed ('ready') vocabulary item.
 * Never calls Gemini. Deterministic IDs ensure idempotency on upsert.
 */
export function generateStudyCardsForVocabulary(
  vocab: VocabularyItem,
  nowIso = new Date().toISOString()
): StudyCardRecord[] {
  if (vocab.status !== 'ready') return [];

  const clozeSentence = buildClozeSentence(vocab.exampleJapanese, vocab.word);

  const specs: Array<{
    cardType: StudyCardType;
    frontJson: Record<string, unknown>;
    backJson: Record<string, unknown>;
  }> = [
    {
      cardType: 'kanji_to_kana_meaning',
      frontJson: {
        promptLabel: 'Kanji → かな + Ma’no',
        word: vocab.word,
        lesson: vocab.lesson,
      },
      backJson: {
        kana: vocab.kana,
        romaji: vocab.romaji,
        meaningUz: vocab.meaningUz,
      },
    },
    {
      cardType: 'kanji_to_parts_assoc',
      frontJson: {
        promptLabel: 'Kanji → Qismlar + Assotsiatsiya',
        word: vocab.word,
        lesson: vocab.lesson,
      },
      backJson: {
        kanjiParts: vocab.kanjiParts,
        associationUz: vocab.associationUz,
        meaningUz: vocab.meaningUz,
      },
    },
    {
      cardType: 'kana_to_kanji_meaning',
      frontJson: {
        promptLabel: 'かな → Kanji + Ma’no',
        kana: vocab.kana,
        romaji: vocab.romaji,
        lesson: vocab.lesson,
      },
      backJson: {
        word: vocab.word,
        meaningUz: vocab.meaningUz,
      },
    },
    {
      cardType: 'kana_meaning_to_kanji',
      frontJson: {
        promptLabel: 'かな + Ma’no → Kanji',
        kana: vocab.kana,
        romaji: vocab.romaji,
        meaningUz: vocab.meaningUz,
        lesson: vocab.lesson,
      },
      backJson: {
        word: vocab.word,
      },
    },
    {
      cardType: 'kana_meaning_to_writing',
      frontJson: {
        promptLabel: 'かな + Ma’no → Kanji yozish',
        kana: vocab.kana,
        romaji: vocab.romaji,
        meaningUz: vocab.meaningUz,
        lesson: vocab.lesson,
        requiresSketchPad: true,
      },
      backJson: {
        word: vocab.word,
        kanjiParts: vocab.kanjiParts,
      },
    },
    {
      cardType: 'example_cloze',
      frontJson: {
        promptLabel: 'Misol gap → Tushib qolgan so‘z',
        clozeJapanese: clozeSentence,
        exampleUz: vocab.exampleUz,
        lesson: vocab.lesson,
      },
      backJson: {
        missingWord: vocab.word,
        kana: vocab.kana,
        exampleJapanese: vocab.exampleJapanese,
        exampleKana: vocab.exampleKana,
        meaningUz: vocab.meaningUz,
      },
    },
  ];

  return specs.map((s) => ({
    id: deterministicUuidFromSeed(`${vocab.id}::${s.cardType}`),
    vocabularyId: vocab.id,
    cardType: s.cardType,
    frontJson: s.frontJson,
    backJson: s.backJson,
    attempts: 0,
    correctCount: 0,
    wrongCount: 0,
    nextReviewAt: nowIso,
    lastReviewedAt: null,
    createdAt: nowIso,
  }));
}

/**
 * Bridges a confirmed VocabularyItem into the existing KotoZen Skill Path Card format
 * so newly imported lessons immediately appear in Skill Path & Dictionary.
 */
export function vocabularyItemToSkillPathCard(
  vocab: VocabularyItem,
  deckOverride?: string
): Card {
  const nowIso = vocab.updatedAt || vocab.createdAt || new Date().toISOString();
  const partsDesc = vocab.kanjiParts
    .map((p) => `${p.kanji} (${p.meaningUz})`)
    .join(' + ');
  const mnemonic = [vocab.associationUz, partsDesc ? `Qismlar: ${partsDesc}` : '']
    .filter(Boolean)
    .join(' • ');
  const noteParts = [
    vocab.romaji ? `Romaji: ${vocab.romaji}` : '',
    vocab.note || '',
  ].filter(Boolean);

  const examples = vocab.exampleJapanese
    ? [
        {
          ja: vocab.exampleJapanese,
          reading: vocab.exampleKana,
          uz: vocab.exampleUz,
        },
      ]
    : [];

  const deckLabel =
    deckOverride?.trim() ||
    (/^\d+$/.test(vocab.lesson) ? `${vocab.lesson}-dars` : vocab.lesson || 'Umumiy');

  return {
    id: deterministicUuidFromSeed(`skillcard::${vocab.lesson}::${vocab.word}`),
    kanji: vocab.word,
    reading: vocab.kana,
    meaning: vocab.meaningUz,
    mnemonic,
    note: noteParts.join(' | '),
    examples,
    compounds: examples.map(
      (ex) => `EX|${JSON.stringify({ ja: ex.ja, reading: ex.reading, uz: ex.uz })}`
    ),
    deck: deckLabel,
    status: 'new',
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    lapses: 0,
    nextReview: nowIso,
    lastReviewed: null,
    createdAt: vocab.createdAt || nowIso,
    updatedAt: nowIso,
  };
}
