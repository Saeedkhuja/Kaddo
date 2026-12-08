import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  PenTool,
  RotateCcw,
  RotateCw,
  Volume2,
  X,
} from 'lucide-react';
import { applySm2Review, formatIntervalUz } from '../lib/sm2';
import { Card, ReviewRating, StudyPhase, UserSettings } from '../types';
import { KanjiSketchPad } from './KanjiSketchPad';

interface LessonSessionProps {
  cards: Card[];
  cardIds: string[];
  initialPhase: StudyPhase;
  settings: UserSettings;
  onSpeak: (text: string) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
  onMarkLearned: (cardId: string) => void;
  onExit: () => void;
}

interface TestQueueItem {
  id: string;
  direction: 'kanji_to_meaning' | 'meaning_to_kanji';
}

function buildTestItems(
  cardIds: string[],
  direction: UserSettings['testDirection']
): TestQueueItem[] {
  const items: TestQueueItem[] = [];
  cardIds.forEach((id, idx) => {
    if (direction === 'kanji_to_meaning') {
      items.push({ id, direction: 'kanji_to_meaning' });
    } else if (direction === 'meaning_to_kanji') {
      items.push({ id, direction: 'meaning_to_kanji' });
    } else {
      items.push({
        id,
        direction: idx % 2 === 0 ? 'kanji_to_meaning' : 'meaning_to_kanji',
      });
    }
  });
  return items;
}

export function LessonSession({
  cards,
  cardIds,
  initialPhase,
  settings,
  onSpeak,
  onReviewCard,
  onMarkLearned,
  onExit,
}: LessonSessionProps) {
  const cardMap = useMemo(() => {
    const map = new Map<string, Card>();
    cards.forEach((c) => map.set(c.id, c));
    return map;
  }, [cards]);

  const [phase, setPhase] = useState<StudyPhase>(initialPhase);
  const [learnQueue, setLearnQueue] = useState<string[]>(() =>
    initialPhase === 'learn' ? [...cardIds] : []
  );
  const [learnHistory, setLearnHistory] = useState<string[]>([]);
  const [learnDone, setLearnDone] = useState(0);

  const [testQueue, setTestQueue] = useState<TestQueueItem[]>(() =>
    initialPhase === 'test' ? buildTestItems(cardIds, settings.testDirection) : []
  );
  const [testDone, setTestDone] = useState(0);
  const [missedItems, setMissedItems] = useState<TestQueueItem[]>([]);

  const [isFlipped, setIsFlipped] = useState(false);
  const [swipeAnim, setSwipeAnim] = useState<'left' | 'right' | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [quizOutcome, setQuizOutcome] = useState<'correct' | 'wrong' | null>(null);
  const [typedKanji, setTypedKanji] = useState('');
  const [writeChecked, setWriteChecked] = useState<'exact' | 'wrong' | null>(null);
  const [showSketchPad, setShowSketchPad] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);

  const spokenKeyRef = useRef('');

  const activeLearnId = phase === 'learn' ? learnQueue[0] : undefined;
  const activeTestItem = phase === 'test' ? testQueue[0] : undefined;
  const currentCard = useMemo(() => {
    const id = phase === 'learn' ? activeLearnId : activeTestItem?.id;
    return id ? cardMap.get(id) : undefined;
  }, [phase, activeLearnId, activeTestItem, cardMap]);

  const currentDirection: 'kanji_to_meaning' | 'meaning_to_kanji' =
    phase === 'learn' ? 'kanji_to_meaning' : activeTestItem?.direction || 'kanji_to_meaning';

  const isSessionFinished =
    (phase === 'learn' && learnQueue.length === 0) ||
    (phase === 'test' && testQueue.length === 0);

  const totalCount =
    phase === 'learn'
      ? Math.max(1, learnDone + learnQueue.length)
      : Math.max(1, testDone + testQueue.length);
  const doneCount = phase === 'learn' ? learnDone : testDone;
  const progressPct = isSessionFinished
    ? 100
    : Math.min(100, Math.round((doneCount / totalCount) * 100));

  // Auto-play pronunciation if enabled
  useEffect(() => {
    if (!currentCard || !settings.autoPlay) return;
    if (phase === 'test' && currentDirection === 'meaning_to_kanji' && !isFlipped) {
      return;
    }
    const key = `${phase}:${currentCard.id}:${isFlipped ? 'b' : 'f'}`;
    if (spokenKeyRef.current === key) return;
    spokenKeyRef.current = key;
    const text = currentCard.reading || currentCard.kanji;
    if (text) onSpeak(text);
  }, [currentCard, phase, currentDirection, isFlipped, settings.autoPlay, onSpeak]);

  // Multiple choice distractors for kanji_to_meaning
  const choiceOptions = useMemo(() => {
    if (
      phase !== 'test' ||
      currentDirection !== 'kanji_to_meaning' ||
      !currentCard ||
      cards.length < 3
    ) {
      return [] as { id: string; meaning: string }[];
    }

    const others = cards
      .filter((c) => c.id !== currentCard.id && c.meaning.trim() !== currentCard.meaning.trim())
      .sort((a, b) => {
        const ha = (a.kanji.charCodeAt(0) + currentCard.kanji.charCodeAt(0)) % 13;
        const hb = (b.kanji.charCodeAt(0) + currentCard.kanji.charCodeAt(0)) % 13;
        return ha - hb;
      })
      .slice(0, 3);

    const combined = [currentCard, ...others];
    const seed = currentCard.id.charCodeAt(0) + currentCard.kanji.length;
    return combined
      .map((item, idx) => ({
        item,
        order: ((idx + 1) * (seed + 7)) % 19,
      }))
      .sort((a, b) => a.order - b.order)
      .map(({ item }) => ({ id: item.id, meaning: item.meaning }));
  }, [phase, currentDirection, currentCard, cards]);

  const intervalPreviews = useMemo(() => {
    if (!currentCard) return { 1: 'Qayta', 2: '1 kun', 3: '1 kun', 4: '4 kun' };
    return {
      1: 'Qayta',
      2: formatIntervalUz(applySm2Review(currentCard, 2).interval),
      3: formatIntervalUz(applySm2Review(currentCard, 3).interval),
      4: formatIntervalUz(applySm2Review(currentCard, 4).interval),
    };
  }, [currentCard]);

  const resetInteraction = useCallback(() => {
    setIsFlipped(false);
    setSwipeAnim(null);
    setSelectedChoice(null);
    setQuizOutcome(null);
    setTypedKanji('');
    setWriteChecked(null);
    spokenKeyRef.current = '';
  }, []);

  const flipCard = useCallback((next?: boolean) => {
    setIsFlipped((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const handleSelectChoice = useCallback(
    (optionId: string) => {
      if (!currentCard || isFlipped || selectedChoice) return;
      const isCorrect = optionId === currentCard.id;
      setSelectedChoice(optionId);
      setQuizOutcome(isCorrect ? 'correct' : 'wrong');
      if (isCorrect) setCorrectCount((c) => c + 1);
      setTimeout(() => setIsFlipped(true), 220);
    },
    [currentCard, isFlipped, selectedChoice]
  );

  const handleCheckWritten = useCallback(() => {
    if (!currentCard || isFlipped) return;
    const input = typedKanji.trim().replace(/\s+/g, '');
    const target = currentCard.kanji.trim().replace(/\s+/g, '');
    if (input) {
      const exact = input === target;
      setWriteChecked(exact ? 'exact' : 'wrong');
      if (exact) setCorrectCount((c) => c + 1);
    } else {
      setWriteChecked(null);
    }
    setIsFlipped(true);
  }, [currentCard, isFlipped, typedKanji]);

  const handleLearnNext = useCallback(
    (deferToEnd: boolean) => {
      if (!currentCard || swipeAnim) return;
      setSwipeAnim(deferToEnd ? 'left' : 'right');
      setTimeout(() => {
        if (!deferToEnd) {
          onMarkLearned(currentCard.id);
        }
        setLearnQueue((prev) => {
          const rest = prev.slice(1);
          if (deferToEnd && rest.length > 0) {
            return [...rest, currentCard.id];
          }
          if (!deferToEnd) setLearnDone((d) => d + 1);
          return rest;
        });
        if (!deferToEnd) {
          setLearnHistory((prev) => [...prev, currentCard.id]);
        }
        resetInteraction();
      }, 170);
    },
    [currentCard, swipeAnim, onMarkLearned, resetInteraction]
  );

  const handleLearnPrev = useCallback(() => {
    if (learnHistory.length === 0 || swipeAnim) return;
    const prevId = learnHistory[learnHistory.length - 1];
    setLearnHistory((h) => h.slice(0, -1));
    setLearnQueue((q) => [prevId, ...q]);
    setLearnDone((d) => Math.max(0, d - 1));
    resetInteraction();
  }, [learnHistory, swipeAnim, resetInteraction]);

  const handleRateTest = useCallback(
    (rating: ReviewRating) => {
      if (!currentCard || !activeTestItem || swipeAnim) return;
      if (!quizOutcome && writeChecked !== 'exact' && rating >= 3) {
        setCorrectCount((c) => c + 1);
      }
      setSwipeAnim(rating === 1 ? 'left' : 'right');
      setTimeout(() => {
        onReviewCard(currentCard.id, rating);
        if (rating === 1) {
          setMissedItems((prev) => [...prev, activeTestItem]);
        }
        setTestQueue((prev) => prev.slice(1));
        setTestDone((d) => d + 1);
        resetInteraction();
      }, 170);
    },
    [
      currentCard,
      activeTestItem,
      swipeAnim,
      quizOutcome,
      writeChecked,
      onReviewCard,
      resetInteraction,
    ]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExit();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        if (e.key === 'Enter' && currentDirection === 'meaning_to_kanji' && !isFlipped) {
          e.preventDefault();
          handleCheckWritten();
        }
        return;
      }
      if (isSessionFinished) return;

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        flipCard();
        return;
      }

      if (phase === 'learn') {
        if (e.key === 'ArrowRight') handleLearnNext(false);
        if (e.key === 'ArrowLeft') handleLearnPrev();
        return;
      }

      if (phase === 'test' && isFlipped) {
        if (e.key === '1') handleRateTest(1);
        if (e.key === '2') handleRateTest(2);
        if (e.key === '3') handleRateTest(3);
        if (e.key === '4') handleRateTest(4);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    onExit,
    currentDirection,
    isFlipped,
    isSessionFinished,
    phase,
    flipCard,
    handleCheckWritten,
    handleLearnNext,
    handleLearnPrev,
    handleRateTest,
  ]);

  const restartTest = (items?: TestQueueItem[]) => {
    setPhase('test');
    setTestQueue(items || buildTestItems(cardIds, settings.testDirection));
    setTestDone(0);
    setMissedItems([]);
    setCorrectCount(0);
    resetInteraction();
  };

  if (isSessionFinished || !currentCard) {
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="app-card rounded-3xl p-7 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#2F6F4E]/15 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>

          <div>
            <h2 className="text-xl font-bold tracking-tight">
              {phase === 'learn' ? 'Ko‘rib chiqish yakunlandi' : 'Test yakunlandi'}
            </h2>
            <p className="text-xs text-[#5F676B] dark:text-[#8B9498] mt-1">
              {phase === 'test'
                ? `${testDone} ta kartadan ${correctCount} tasi to‘g‘ri topildi.`
                : `${learnDone} ta karta ko‘rib chiqildi.`}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            {phase === 'learn' && (
              <button
                type="button"
                onClick={() => restartTest()}
                className="w-full py-3 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-bold text-sm"
              >
                Endi test qilish
              </button>
            )}

            {phase === 'test' && missedItems.length > 0 && (
              <button
                type="button"
                onClick={() => restartTest(missedItems)}
                className="w-full py-3 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-bold text-sm flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                Xato qilinganlarni qaytarish ({missedItems.length})
              </button>
            )}

            <button
              type="button"
              onClick={() => restartTest()}
              className="w-full py-2.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.07] font-semibold text-sm flex items-center justify-center gap-1.5"
            >
              <RotateCw className="w-4 h-4" />
              Qayta test
            </button>

            <button
              type="button"
              onClick={onExit}
              className="w-full py-2.5 rounded-xl text-xs font-medium text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2]"
            >
              Bosh sahifaga qaytish
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto space-y-4">
      {/* Top Bar */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          className="w-9 h-9 rounded-xl bg-black/[0.05] dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center shrink-0"
          aria-label="Orqaga"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex-1 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#5F676B] dark:text-[#8B9498]">
            <span className="font-medium">
              {phase === 'learn' ? 'Flipcard' : 'Test'}
            </span>
            <span>
              {Math.min(doneCount + 1, totalCount)} / {totalCount}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-black/[0.08] dark:bg-[#1B1E20] overflow-hidden">
            <div
              className="h-full bg-[#2F6F4E] dark:bg-[#52B788] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 3D Flip Card */}
      <div
        className={`perspective-1200 ${
          swipeAnim === 'left'
            ? 'animate-swipe-left'
            : swipeAnim === 'right'
            ? 'animate-swipe-right'
            : ''
        }`}
      >
        <div
          onClick={() => {
            if (!isFlipped) flipCard(true);
          }}
          className={`relative w-full min-h-[360px] transition-transform duration-500 preserve-3d cursor-pointer ${
            isFlipped ? 'rotate-y-180' : ''
          }`}
        >
          {/* FRONT SIDE */}
          <div className="backface-hidden app-card rounded-3xl p-6 sm:p-7 min-h-[360px] flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498]">
              <span>
                {phase === 'learn'
                  ? 'Kanji'
                  : currentDirection === 'kanji_to_meaning'
                  ? 'Tarjimasini toping'
                  : 'Kanjini eslang'}
              </span>
              {(currentDirection === 'kanji_to_meaning' || phase === 'learn') && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSpeak(currentCard.reading || currentCard.kanji);
                  }}
                  className="w-8 h-8 rounded-lg bg-black/[0.05] dark:bg-[#101213] flex items-center justify-center hover:text-[#2F6F4E] dark:hover:text-[#52B788]"
                  title="Eshitish"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {currentDirection === 'kanji_to_meaning' || phase === 'learn' ? (
              <div className="my-auto py-4 text-center space-y-3">
                <div className="font-jp font-bold text-5xl sm:text-6xl tracking-tight text-[#141617] dark:text-[#EEF1F2]">
                  {currentCard.kanji}
                </div>

                {settings.showReading && currentCard.reading && (
                  <div className="font-jp text-lg text-[#5F676B] dark:text-[#8B9498]">
                    {currentCard.reading}
                  </div>
                )}

                {phase === 'test' && choiceOptions.length >= 2 && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="grid grid-cols-1 gap-2 pt-4 text-left"
                  >
                    {choiceOptions.map((opt) => {
                      const picked = selectedChoice === opt.id;
                      const isTarget = opt.id === currentCard.id;
                      let btnStyle =
                        'bg-[#F5F6F7] dark:bg-[#101213] border-black/[0.08] dark:border-white/[0.08] hover:border-[#2F6F4E]/50 dark:hover:border-[#52B788]/50';
                      if (selectedChoice) {
                        if (isTarget) {
                          btnStyle =
                            'bg-[#2F6F4E]/15 dark:bg-[#52B788]/20 border-[#2F6F4E] dark:border-[#52B788] text-[#2F6F4E] dark:text-[#52B788]';
                        } else if (picked) {
                          btnStyle =
                            'bg-[#c93b32]/15 border-[#c93b32] text-[#c93b32]';
                        }
                      }
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectChoice(opt.id)}
                          disabled={Boolean(selectedChoice)}
                          className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors flex items-center justify-between ${btnStyle}`}
                        >
                          <span>{opt.meaning}</span>
                          {selectedChoice && isTarget && <Check className="w-4 h-4 shrink-0" />}
                          {selectedChoice && picked && !isTarget && (
                            <X className="w-4 h-4 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div
                onClick={(e) => e.stopPropagation()}
                className="my-auto py-3 space-y-4 text-center"
              >
                <div>
                  <div className="text-2xl sm:text-3xl font-bold text-[#141617] dark:text-[#EEF1F2]">
                    {currentCard.meaning}
                  </div>
                  {currentCard.reading && (
                    <div className="font-jp text-base text-[#2F6F4E] dark:text-[#52B788] mt-1">
                      {currentCard.reading}
                    </div>
                  )}
                </div>

                <div className="space-y-2 text-left">
                  <div className="flex gap-2">
                    <input
                      value={typedKanji}
                      onChange={(e) => setTypedKanji(e.target.value)}
                      placeholder="Kanji yozing (ixtiyoriy)..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.08] dark:border-white/[0.08] font-jp text-sm focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
                    />
                    <button
                      type="button"
                      onClick={handleCheckWritten}
                      className="px-4 py-2.5 rounded-xl bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617] text-xs font-bold shrink-0"
                    >
                      Ochish
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSketchPad((s) => !s)}
                    className="text-xs font-medium text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2] inline-flex items-center gap-1"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    {showSketchPad ? 'Taxtani yopish' : 'Qo‘lda chizib ko‘rish'}
                  </button>

                  {showSketchPad && <KanjiSketchPad resetTrigger={currentCard.id} />}
                </div>
              </div>
            )}

            <div className="text-center text-[11px] text-[#5F676B] dark:text-[#8B9498] pt-2">
              Javobni ko‘rish uchun kartani bosing (yoki Space)
            </div>
          </div>

          {/* BACK SIDE */}
          <div
            onClick={(e) => {
              e.stopPropagation();
              flipCard(false);
            }}
            className="backface-hidden rotate-y-180 app-card rounded-3xl p-6 sm:p-7 min-h-[360px] flex flex-col justify-between absolute inset-0 overflow-y-auto"
          >
            <div className="space-y-4">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-jp font-bold text-4xl text-[#141617] dark:text-[#EEF1F2]">
                    {currentCard.kanji}
                  </div>
                  {currentCard.reading && (
                    <div className="font-jp text-base text-[#2F6F4E] dark:text-[#52B788] mt-0.5">
                      {currentCard.reading}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSpeak(currentCard.reading || currentCard.kanji);
                  }}
                  className="w-9 h-9 rounded-xl bg-black/[0.05] dark:bg-[#101213] flex items-center justify-center hover:text-[#2F6F4E] dark:hover:text-[#52B788]"
                  title="Eshitish"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>

              {/* Outcome pill if answered */}
              {(quizOutcome || writeChecked) && (
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                    quizOutcome === 'correct' || writeChecked === 'exact'
                      ? 'bg-[#2F6F4E]/15 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788]'
                      : 'bg-[#c93b32]/15 text-[#c93b32]'
                  }`}
                >
                  {quizOutcome === 'correct' || writeChecked === 'exact' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      To‘g‘ri topdingiz
                    </>
                  ) : (
                    <>
                      <X className="w-3.5 h-3.5" />
                      To‘g‘ri javobni eslab qoling
                    </>
                  )}
                </div>
              )}

              {/* Uzb tarjima */}
              <div className="p-3.5 rounded-2xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07]">
                <span className="block text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mb-0.5">
                  Uzb tarjima
                </span>
                <div className="text-lg font-bold text-[#141617] dark:text-[#EEF1F2]">
                  {currentCard.meaning}
                </div>
              </div>

              {/* Kanji mnemonic */}
              {currentCard.note && (
                <div className="p-3.5 rounded-2xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07]">
                  <span className="block text-[11px] font-semibold text-[#2F6F4E] dark:text-[#52B788] mb-0.5">
                    Kanji mnemonic
                  </span>
                  <p className="text-sm leading-relaxed text-[#141617] dark:text-[#EEF1F2]">
                    {currentCard.note}
                  </p>
                </div>
              )}

              {/* Uzb mnemonic */}
              {currentCard.mnemonic && (
                <div className="p-3.5 rounded-2xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07]">
                  <span className="block text-[11px] font-semibold text-[#C87A2B] dark:text-[#E0A458] mb-0.5">
                    Uzb mnemonic
                  </span>
                  <p className="text-sm leading-relaxed text-[#141617] dark:text-[#EEF1F2]">
                    {currentCard.mnemonic}
                  </p>
                </div>
              )}
            </div>

            <div className="text-center text-[11px] text-[#5F676B] dark:text-[#8B9498] pt-3">
              Oldiga o‘girish uchun bosing
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      {phase === 'learn' ? (
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleLearnPrev}
            disabled={learnHistory.length === 0}
            className="py-3 rounded-xl bg-black/[0.05] dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] text-xs font-semibold disabled:opacity-35 flex items-center justify-center gap-1"
          >
            <ChevronLeft className="w-4 h-4" />
            Oldingi
          </button>
          <button
            type="button"
            onClick={() => handleLearnNext(true)}
            className="py-3 rounded-xl bg-black/[0.05] dark:bg-[#1B1E20] border border-black/[0.06] dark:border-white/[0.08] text-xs font-semibold"
          >
            Keyinroq
          </button>
          <button
            type="button"
            onClick={() => handleLearnNext(false)}
            className="py-3 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] text-xs font-bold flex items-center justify-center gap-1"
          >
            <Check className="w-4 h-4" />
            Yodladim
          </button>
        </div>
      ) : isFlipped ? (
        <div className="grid grid-cols-4 gap-2">
          {(
            [
              {
                rating: 1 as ReviewRating,
                label: 'Qayta',
                hint: intervalPreviews[1],
                cls: 'bg-[#c93b32]/12 border-[#c93b32]/30 text-[#c93b32]',
              },
              {
                rating: 2 as ReviewRating,
                label: 'Qiyin',
                hint: intervalPreviews[2],
                cls: 'bg-[#d48b3b]/12 border-[#d48b3b]/30 text-[#d48b3b]',
              },
              {
                rating: 3 as ReviewRating,
                label: 'Yaxshi',
                hint: intervalPreviews[3],
                cls: 'bg-[#2F6F4E]/15 dark:bg-[#52B788]/15 border-[#2F6F4E]/35 dark:border-[#52B788]/35 text-[#2F6F4E] dark:text-[#52B788]',
              },
              {
                rating: 4 as ReviewRating,
                label: 'Oson',
                hint: intervalPreviews[4],
                cls: 'bg-[#2F6F4E] dark:bg-[#52B788] border-transparent text-white dark:text-[#141617]',
              },
            ]
          ).map((btn) => (
            <button
              key={btn.rating}
              type="button"
              onClick={() => handleRateTest(btn.rating)}
              className={`py-2.5 px-2 rounded-xl border text-center transition-transform active:scale-[0.98] ${btn.cls}`}
            >
              <div className="text-xs font-bold">{btn.label}</div>
              <div className="text-[10px] opacity-80 mt-0.5">{btn.hint}</div>
            </button>
          ))}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => flipCard(true)}
          className="w-full py-3 rounded-xl bg-black/[0.06] dark:bg-[#1B1E20] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold"
        >
          Javobni ko‘rsatish
        </button>
      )}
    </div>
  );
}
