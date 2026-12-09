import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  RotateCcw,
  RotateCw,
  Volume2,
} from 'lucide-react';
import { applySm2Review, formatIntervalUz } from '../lib/sm2';
import { Card, ReviewRating, StudyPhase, UserSettings } from '../types';
import { MnemonicDisplay } from './MnemonicDisplay';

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

  const [testQueue, setTestQueue] = useState<string[]>(() =>
    initialPhase === 'test' ? [...cardIds] : []
  );
  const [testDone, setTestDone] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);

  const [isFlipped, setIsFlipped] = useState(false);
  const [swipeAnim, setSwipeAnim] = useState<'left' | 'right' | null>(null);
  const [goodCount, setGoodCount] = useState(0);

  const spokenKeyRef = useRef('');

  const activeId = phase === 'learn' ? learnQueue[0] : testQueue[0];
  const currentCard = useMemo(
    () => (activeId ? cardMap.get(activeId) : undefined),
    [activeId, cardMap]
  );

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

  // Auto-play only on card back so front stays strictly Kanji-only
  useEffect(() => {
    if (!currentCard || !settings.autoPlay || !isFlipped) return;
    const key = `${phase}:${currentCard.id}:back`;
    if (spokenKeyRef.current === key) return;
    spokenKeyRef.current = key;
    const text = currentCard.reading || currentCard.kanji;
    if (text) onSpeak(text);
  }, [currentCard, phase, isFlipped, settings.autoPlay, onSpeak]);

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
    spokenKeyRef.current = '';
  }, []);

  const flipCard = useCallback((next?: boolean) => {
    setIsFlipped((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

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
      if (!currentCard || swipeAnim) return;
      if (rating >= 3) {
        setGoodCount((c) => c + 1);
      }
      setSwipeAnim(rating === 1 ? 'left' : 'right');
      setTimeout(() => {
        onReviewCard(currentCard.id, rating);
        if (rating === 1) {
          setMissedIds((prev) => [...prev, currentCard.id]);
        }
        setTestQueue((prev) => prev.slice(1));
        setTestDone((d) => d + 1);
        resetInteraction();
      }, 170);
    },
    [currentCard, swipeAnim, onReviewCard, resetInteraction]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExit();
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
    isFlipped,
    isSessionFinished,
    phase,
    flipCard,
    handleLearnNext,
    handleLearnPrev,
    handleRateTest,
  ]);

  const restartTest = (ids?: string[]) => {
    setPhase('test');
    setTestQueue(ids ? [...ids] : [...cardIds]);
    setTestDone(0);
    setMissedIds([]);
    setGoodCount(0);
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
                ? `${testDone} ta kartadan ${goodCount} tasi eslandi.`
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

            {phase === 'test' && missedIds.length > 0 && (
              <button
                type="button"
                onClick={() => restartTest(missedIds)}
                className="w-full py-3 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-bold text-sm flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                Qayta ko‘rish ({missedIds.length})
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

  const cardDeck = (currentCard.deck || 'Asosiy').trim() || 'Asosiy';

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
          className={`relative w-full min-h-[340px] transition-transform duration-500 preserve-3d cursor-pointer ${
            isFlipped ? 'rotate-y-180' : ''
          }`}
        >
          {/* FRONT SIDE: ONLY KANJI */}
          <div className="backface-hidden app-card rounded-3xl p-6 sm:p-7 min-h-[340px] flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498]">
              <span>Kanji</span>
              <span className="px-2 py-0.5 rounded-md bg-black/[0.05] dark:bg-[#101213] border border-black/[0.05] dark:border-white/[0.06]">
                {cardDeck}
              </span>
            </div>

            <div className="my-auto py-6 text-center">
              <div className="font-jp font-bold text-6xl sm:text-7xl tracking-tight text-[#141617] dark:text-[#EEF1F2]">
                {currentCard.kanji}
              </div>
            </div>

            <div className="text-center text-[11px] text-[#5F676B] dark:text-[#8B9498]">
              Javobni ko‘rish uchun bosing (Space)
            </div>
          </div>

          {/* BACK SIDE */}
          <div
            onClick={(e) => {
              e.stopPropagation();
              flipCard(false);
            }}
            className="backface-hidden rotate-y-180 app-card rounded-3xl p-6 sm:p-7 min-h-[340px] flex flex-col justify-between absolute inset-0 overflow-y-auto"
          >
            <div className="space-y-4">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-jp font-bold text-4xl text-[#141617] dark:text-[#EEF1F2]">
                      {currentCard.kanji}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-black/[0.05] dark:bg-[#101213] text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498]">
                      {cardDeck}
                    </span>
                  </div>
                  {currentCard.reading && (
                    <div className="font-jp text-base text-[#2F6F4E] dark:text-[#52B788] mt-1">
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

              {/* Uzb tarjima */}
              <div className="p-3.5 rounded-2xl bg-[#F5F6F7] dark:bg-[#101213] border border-black/[0.06] dark:border-white/[0.07]">
                <span className="block text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mb-0.5">
                  Uzb tarjima
                </span>
                <div className="text-lg font-bold text-[#141617] dark:text-[#EEF1F2]">
                  {currentCard.meaning}
                </div>
              </div>

              {/* Kanji mnemonic (separated rows) & Uzb mnemonic (highlighted) */}
              <MnemonicDisplay
                kanjiNote={currentCard.note}
                uzbMnemonic={currentCard.mnemonic}
              />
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
