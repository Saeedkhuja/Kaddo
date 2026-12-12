import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHighlightToInput,
  extractKanjiChars,
  getUniqueDecks,
  hasHighlightMarkers,
  matchHighlightShortcut,
  parseKanjiMnemonics,
  serializeKanjiMnemonics,
} from '../src/lib/mnemonic.ts';
import {
  applySm2Review,
  calculateSm2,
  isCardDue,
  isCardLearnedForProgress,
} from '../src/lib/sm2.ts';

test('extractKanjiChars splits compound 2-3 kanji words in order', () => {
  assert.deepEqual(extractKanjiChars('火山'), ['火', '山']);
  assert.deepEqual(extractKanjiChars('日本語'), ['日', '本', '語']);
  assert.deepEqual(extractKanjiChars('食べる'), ['食']);
  assert.deepEqual(extractKanjiChars('ひらがな'), []);
});

test('serializeKanjiMnemonics & parseKanjiMnemonics keep multiple kanji parts separated', () => {
  const encoded = serializeKanjiMnemonics([
    { kanji: '火', text: '==Olov== shakli' },
    { kanji: '山', text: '@@Tog‘@@ cho‘qqisi' },
    { kanji: '学', text: '' },
  ]);

  const parsed = parseKanjiMnemonics(encoded);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].kanji, '火');
  assert.equal(parsed[0].text, '==Olov== shakli');
  assert.equal(parsed[1].kanji, '山');
  assert.equal(parsed[1].text, '@@Tog‘@@ cho‘qqisi');

  const legacy = parseKanjiMnemonics('日: quyosh\n本: ildiz');
  assert.equal(legacy.length, 2);
  assert.equal(legacy[0].kanji, '日');
  assert.equal(legacy[0].text, 'quyosh');
  assert.equal(legacy[1].kanji, '本');
  assert.equal(legacy[1].text, 'ildiz');
});

test('applyHighlightToInput supports two colors (== amber & @@ blue), switching, and toggling', () => {
  const wrapped = applyHighlightToInput('Olov issiq narsa', 5, 10, '==');
  assert.equal(wrapped.nextValue, 'Olov ==issiq== narsa');
  assert.equal(wrapped.nextStart, 7);
  assert.equal(wrapped.nextEnd, 12);

  // Switching inner selection from amber (==) to blue (@@)
  const switched = applyHighlightToInput(wrapped.nextValue, wrapped.nextStart, wrapped.nextEnd, '@@');
  assert.equal(switched.nextValue, 'Olov @@issiq@@ narsa');

  const unwrapped = applyHighlightToInput(switched.nextValue, switched.nextStart, switched.nextEnd, '@@');
  assert.equal(unwrapped.nextValue, 'Olov issiq narsa');

  const insertedBlue = applyHighlightToInput('Salom ', 6, 6, '@@');
  assert.equal(insertedBlue.nextValue, 'Salom @@@@');
  assert.equal(insertedBlue.nextStart, 8);

  const exitedBlue = applyHighlightToInput('Salom @@dunyo@@', 13, 13, '@@');
  assert.equal(exitedBlue.nextValue, 'Salom @@dunyo@@');
  assert.equal(exitedBlue.nextStart, 15);

  assert.equal(hasHighlightMarkers('Odiiy matn'), false);
  assert.equal(hasHighlightMarkers('Bu ==sariq== va @@kok@@'), true);
});

test('matchHighlightShortcut distinguishes Ctrl+B (amber) and Ctrl+I (blue)', () => {
  assert.equal(
    matchHighlightShortcut({ ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, key: 'b' }),
    '=='
  );
  assert.equal(
    matchHighlightShortcut({ ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, key: 'i' }),
    '@@'
  );
  assert.equal(
    matchHighlightShortcut({ ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, key: 'b' }),
    null
  );
});

test('Japanese SRS uses Qayta (Bugun), Yaxshi (3 kun), Oson (7 kun) and gentler progression', () => {
  const freshCard = {
    id: 'c1',
    kanji: '火山',
    reading: 'かざん',
    meaning: 'Vulqon',
    mnemonic: '',
    note: '',
    compounds: [],
    deck: 'N5',
    status: 'new' as const,
    interval: 0,
    easeFactor: 1.8,
    repetitions: 0,
    lapses: 0,
    nextReview: '2026-12-12T00:00:00.000Z',
    lastReviewed: null,
    createdAt: '2026-12-12T00:00:00.000Z',
    updatedAt: '2026-12-12T00:00:00.000Z',
  };

  assert.equal(calculateSm2(freshCard, 1).label, 'Bugun');
  assert.equal(calculateSm2(freshCard, 3).intervalDays, 3);
  assert.equal(calculateSm2(freshCard, 4).intervalDays, 7);

  const now = new Date('2026-12-12T10:00:00.000Z');
  const afterGood1 = applySm2Review(freshCard, 3, now);
  assert.equal(afterGood1.interval, 3);
  assert.equal(afterGood1.repetitions, 1);
  assert.equal(isCardLearnedForProgress(afterGood1), true);
  assert.equal(isCardDue(afterGood1, now.getTime()), false);

  const afterGood2 = applySm2Review(afterGood1, 3, now);
  assert.equal(afterGood2.interval, 5);

  const afterEasy1 = applySm2Review(freshCard, 4, now);
  assert.equal(afterEasy1.interval, 7);
  const afterEasy2 = applySm2Review(afterEasy1, 4, now);
  assert.equal(afterEasy2.interval, 12);

  // Qayta keeps card due immediately and removes from learned progress until passed again
  const afterAgain = applySm2Review(afterGood1, 1, now);
  assert.equal(afterAgain.interval, 0);
  assert.equal(afterAgain.repetitions, 0);
  assert.equal(isCardDue(afterAgain, now.getTime()), true);
  assert.equal(isCardLearnedForProgress(afterAgain), false);
});

test('getUniqueDecks returns Asosiy first plus custom decks', () => {
  const sample = (deck: string) => ({
    id: deck,
    deck,
  });
  assert.deepEqual(getUniqueDecks([sample('N5'), sample('Fe’llar'), sample('Asosiy')]), [
    'Asosiy',
    'Fe’llar',
    'N5',
  ]);
});
