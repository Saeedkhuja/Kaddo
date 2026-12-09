import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHighlightToInput,
  extractKanjiChars,
  getUniqueDecks,
  parseKanjiMnemonics,
  serializeKanjiMnemonics,
} from '../src/lib/mnemonic.ts';

test('extractKanjiChars splits compound 2-3 kanji words in order', () => {
  assert.deepEqual(extractKanjiChars('火山'), ['火', '山']);
  assert.deepEqual(extractKanjiChars('日本語'), ['日', '本', '語']);
  assert.deepEqual(extractKanjiChars('食べる'), ['食']);
  assert.deepEqual(extractKanjiChars('ひらがな'), []);
});

test('serializeKanjiMnemonics & parseKanjiMnemonics keep multiple kanji parts separated', () => {
  const encoded = serializeKanjiMnemonics([
    { kanji: '火', text: '==Olov== shakli' },
    { kanji: '山', text: 'Tog‘ cho‘qqisi' },
    { kanji: '学', text: '' },
  ]);

  const parsed = parseKanjiMnemonics(encoded);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].kanji, '火');
  assert.equal(parsed[0].text, '==Olov== shakli');
  assert.equal(parsed[1].kanji, '山');
  assert.equal(parsed[1].text, 'Tog‘ cho‘qqisi');

  const legacy = parseKanjiMnemonics('日: quyosh\n本: ildiz');
  assert.equal(legacy.length, 2);
  assert.equal(legacy[0].kanji, '日');
  assert.equal(legacy[0].text, 'quyosh');
  assert.equal(legacy[1].kanji, '本');
  assert.equal(legacy[1].text, 'ildiz');
});

test('applyHighlightToInput wraps, unwraps, inserts empty markers, and exits marker on second toggle', () => {
  const wrapped = applyHighlightToInput('Olov issiq narsa', 5, 10);
  assert.equal(wrapped.nextValue, 'Olov ==issiq== narsa');
  assert.equal(wrapped.nextStart, 7);
  assert.equal(wrapped.nextEnd, 12);

  const unwrapped = applyHighlightToInput(wrapped.nextValue, wrapped.nextStart, wrapped.nextEnd);
  assert.equal(unwrapped.nextValue, 'Olov issiq narsa');

  const inserted = applyHighlightToInput('Salom ', 6, 6);
  assert.equal(inserted.nextValue, 'Salom ====');
  assert.equal(inserted.nextStart, 8);

  const exited = applyHighlightToInput('Salom ==dunyo==', 13, 13);
  assert.equal(exited.nextValue, 'Salom ==dunyo==');
  assert.equal(exited.nextStart, 15);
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
