import { useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { KanjiPart, StudyCardRecord } from '../types';
import { KanjiSketchPad } from './KanjiSketchPad';

interface StudyCardsModalProps {
  studyCards: StudyCardRecord[];
  onClose: () => void;
}

export function StudyCardsModal({ studyCards, onClose }: StudyCardsModalProps) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [stats, setStats] = useState({ correct: 0, wrong: 0 });

  if (studyCards.length === 0) return null;

  const current = studyCards[index];
  const finished = index >= studyCards.length;

  const handleAnswer = (isCorrect: boolean) => {
    setStats((s) => ({
      correct: s.correct + (isCorrect ? 1 : 0),
      wrong: s.wrong + (isCorrect ? 0 : 1),
    }));
    setFlipped(false);
    setTypedAnswer('');
    setIndex((i) => i + 1);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 zen-glass p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in w-full sm:max-w-lg bg-[#F6F4EE] dark:bg-[#161D1A] border border-black/10 dark:border-white/12 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2F6F4E] dark:text-[#52B788]">
              6 xil Study Card mashqi
            </div>
            <div className="text-xs text-[#5E675D] dark:text-[#95A399] tabular-nums">
              {Math.min(index + 1, studyCards.length)} / {studyCards.length} • To‘g‘ri:{' '}
              {stats.correct}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/[0.09] flex items-center justify-center"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {finished ? (
          <div className="py-6 text-center space-y-4">
            <h3 className="text-xl font-bold">Mashq yakunlandi!</h3>
            <p className="text-sm text-[#5E675D] dark:text-[#95A399] tabular-nums">
              To‘g‘ri: {stats.correct} • Qayta ko‘rish: {stats.wrong}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setIndex(0);
                  setFlipped(false);
                  setStats({ correct: 0, wrong: 0 });
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#EDE9DF] dark:bg-[#1E2723] font-semibold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Qayta boshlash
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] font-bold text-xs"
              >
                Yopish
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-[#FFFDF9] dark:bg-[#1D2622] border border-black/[0.07] dark:border-white/[0.08] space-y-4">
            <div className="text-xs font-bold text-[#2F6F4E] dark:text-[#52B788]">
              {String(current.frontJson.promptLabel || current.cardType)}
            </div>

            <div className="space-y-2 text-center py-2">
              {Boolean(current.frontJson.word) && (
                <div className="font-jp text-4xl font-black">{String(current.frontJson.word)}</div>
              )}
              {Boolean(current.frontJson.clozeJapanese) && (
                <div className="space-y-1.5">
                  <div className="font-jp text-lg font-bold leading-relaxed">
                    {String(current.frontJson.clozeJapanese)}
                  </div>
                  {Boolean(current.frontJson.exampleUz) && (
                    <div className="text-xs text-[#5E675D] dark:text-[#95A399]">
                      «{String(current.frontJson.exampleUz)}»
                    </div>
                  )}
                </div>
              )}
              {!current.frontJson.word && !current.frontJson.clozeJapanese && (
                <div className="space-y-1">
                  {Boolean(current.frontJson.meaningUz) && (
                    <div className="text-xl font-bold">{String(current.frontJson.meaningUz)}</div>
                  )}
                  {Boolean(current.frontJson.kana) && (
                    <div className="font-jp text-lg font-semibold text-[#2F6F4E] dark:text-[#52B788]">
                      {String(current.frontJson.kana)}
                    </div>
                  )}
                </div>
              )}
            </div>

            {!flipped &&
              (current.cardType === 'kana_meaning_to_kanji' ||
                current.cardType === 'kana_meaning_to_writing' ||
                current.cardType === 'example_cloze') && (
                <div className="space-y-2">
                  <input
                    value={typedAnswer}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    placeholder="Javobni yozing..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F6F4EE] dark:bg-[#101613] border border-black/[0.08] dark:border-white/10 font-jp text-center font-bold text-base"
                  />
                  {Boolean(current.frontJson.requiresSketchPad) && (
                    <KanjiSketchPad resetTrigger={current.id} />
                  )}
                </div>
              )}

            {flipped ? (
              <div className="space-y-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                <div className="space-y-1.5 text-sm">
                  {Boolean(current.backJson.word) && (
                    <div className="font-jp text-2xl font-black text-center">
                      {String(current.backJson.word)}
                    </div>
                  )}
                  {Boolean(current.backJson.missingWord) && (
                    <div className="text-center space-y-1">
                      <div className="font-jp text-2xl font-black text-[#2F6F4E] dark:text-[#52B788]">
                        {String(current.backJson.missingWord)}
                      </div>
                      <div className="font-jp text-xs">{String(current.backJson.exampleJapanese || '')}</div>
                    </div>
                  )}
                  {Boolean(current.backJson.kana) && (
                    <div className="font-jp text-center text-[#2F6F4E] dark:text-[#52B788] font-semibold">
                      {String(current.backJson.kana)}{' '}
                      {current.backJson.romaji ? `(${String(current.backJson.romaji)})` : ''}
                    </div>
                  )}
                  {Boolean(current.backJson.meaningUz) && (
                    <div className="text-center font-bold">{String(current.backJson.meaningUz)}</div>
                  )}
                  {Array.isArray(current.backJson.kanjiParts) &&
                    current.backJson.kanjiParts.length > 0 && (
                      <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                        {(current.backJson.kanjiParts as KanjiPart[]).map((p, i) => (
                          <span
                            key={i}
                            className="px-2 py-1 rounded-lg bg-[#EDE9DF] dark:bg-[#101613] text-xs"
                          >
                            <strong className="font-jp">{p.kanji}</strong>: {p.meaningUz}
                          </span>
                        ))}
                      </div>
                    )}
                  {Boolean(current.backJson.associationUz) && (
                    <div className="p-2.5 rounded-xl bg-[#C87A2B]/10 text-xs text-center">
                      {String(current.backJson.associationUz)}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAnswer(false)}
                    className="py-2.5 rounded-xl bg-[#c93b32]/14 text-[#a1261e] dark:text-[#ff7a70] font-bold text-xs"
                  >
                    Bilmadim
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAnswer(true)}
                    className="py-2.5 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] font-bold text-xs inline-flex items-center justify-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    To‘g‘ri
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setFlipped(true)}
                className="w-full py-2.5 rounded-xl bg-[#EDE9DF] dark:bg-[#101613] font-bold text-xs"
              >
                Javobni ko‘rish
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
