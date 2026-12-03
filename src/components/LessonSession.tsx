import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  GraduationCap,
  Headphones,
  Lightbulb,
  MessageSquareText,
  PenTool,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { ProgressMutationInput } from '../lib/gamification';
import { getSessionCompleteMessage } from '../lib/humor';
import { calculateSm2 } from '../lib/sm2';
import { getCardExamples } from '../lib/storage';
import { prefetchJapaneseAudio } from '../lib/tts';
import {
  Card,
  ExampleSentence,
  ReviewRating,
  StudyPhase,
  TestDirection,
  UserSettings,
} from '../types';
import { CopyButton } from './CopyButton';
import { KanjiSketchPad } from './KanjiSketchPad';

interface LessonSessionProps {
  title: string;
  stageKey: string | null;
  isCheckpoint?: boolean;
  initialPhase: StudyPhase;
  sessionCards: Card[];
  allCards: Card[];
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onMarkLearned: (cardId: string) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
  onRecordProgress: (input: ProgressMutationInput) => void;
  onSpeak: (text: string) => Promise<void>;
  onExit: () => void;
  onNextStage?: () => void;
  nextStageTitle?: string;
}

type ChallengeVariant = 'kanji_to_meaning' | 'meaning_to_kanji' | 'listen';

interface TestQueueItem {
  cardId: string;
  variant: ChallengeVariant;
}

const RATING_CONFIG: {
  rating: ReviewRating;
  label: string;
  keyHint: string;
  colorClass: string;
}[] = [
  {
    rating: 1,
    label: 'Bilmadim',
    keyHint: '1',
    colorClass:
      'bg-[#c93b32]/10 hover:bg-[#c93b32]/18 text-[#a1261e] dark:text-[#ff7a70] border-[#c93b32]/30',
  },
  {
    rating: 2,
    label: 'Qiyin',
    keyHint: '2',
    colorClass:
      'bg-[#C87A2B]/12 hover:bg-[#C87A2B]/20 text-[#925413] dark:text-[#E0A458] border-[#C87A2B]/30',
  },
  {
    rating: 3,
    label: 'Yaxshi',
    keyHint: '3',
    colorClass:
      'bg-[#2F6F4E]/12 hover:bg-[#2F6F4E]/22 text-[#23543A] dark:text-[#52B788] border-[#2F6F4E]/30 dark:border-[#52B788]/30',
  },
  {
    rating: 4,
    label: 'Oson',
    keyHint: '4',
    colorClass:
      'bg-[#3B6E8C]/12 hover:bg-[#3B6E8C]/20 text-[#265069] dark:text-[#78B7DC] border-[#3B6E8C]/30',
  },
];

function highlightWordInSentence(sentence: string, target: string) {
  const cleanTarget = target.trim();
  if (!cleanTarget || !sentence.includes(cleanTarget)) return sentence;
  const parts = sentence.split(cleanTarget);
  return parts.map((part, idx) => (
    <span key={idx}>
      {part}
      {idx < parts.length - 1 && (
        <span className="px-1 py-0.5 rounded bg-[#2F6F4E]/15 dark:bg-[#52B788]/20 text-[#2F6F4E] dark:text-[#52B788] font-bold">
          {cleanTarget}
        </span>
      )}
    </span>
  ));
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function LessonSession({
  title,
  stageKey,
  isCheckpoint = false,
  initialPhase,
  sessionCards,
  allCards,
  settings,
  onUpdateSettings,
  onMarkLearned,
  onReviewCard,
  onRecordProgress,
  onSpeak,
  onExit,
  onNextStage,
  nextStageTitle,
}: LessonSessionProps) {
  const [phase, setPhase] = useState<StudyPhase>(initialPhase);
  const [testDirection, setTestDirection] = useState<TestDirection>(
    settings.testDirection || 'both'
  );

  // Build initial queues once per phase switch
  const buildLearnIds = useCallback(() => {
    const newOnes = sessionCards.filter((c) => c.status === 'new');
    const source = newOnes.length > 0 ? newOnes : sessionCards;
    return source.map((c) => c.id);
  }, [sessionCards]);

  const buildTestItems = useCallback(
    (dir: TestDirection): TestQueueItem[] => {
      return sessionCards.map((c, idx) => {
        if (dir === 'kanji_to_meaning') {
          if (isCheckpoint && idx % 4 === 2) {
            return { cardId: c.id, variant: 'listen' };
          }
          return { cardId: c.id, variant: 'kanji_to_meaning' };
        }
        if (dir === 'meaning_to_kanji') {
          return { cardId: c.id, variant: 'meaning_to_kanji' };
        }
        // 'both'
        if (isCheckpoint && idx % 5 === 3) {
          return { cardId: c.id, variant: 'listen' };
        }
        return {
          cardId: c.id,
          variant: idx % 2 === 0 ? 'kanji_to_meaning' : 'meaning_to_kanji',
        };
      });
    },
    [sessionCards, isCheckpoint]
  );

  const [learnQueue, setLearnQueue] = useState<string[]>(() =>
    initialPhase === 'learn' ? buildLearnIds() : []
  );
  const [learnHistory, setLearnHistory] = useState<string[]>([]);
  const [learnTotal, setLearnTotal] = useState<number>(() =>
    initialPhase === 'learn' ? buildLearnIds().length : 0
  );
  const [learnDone, setLearnDone] = useState(0);

  const [testQueue, setTestQueue] = useState<TestQueueItem[]>(() =>
    initialPhase === 'test' ? buildTestItems(settings.testDirection || 'both') : []
  );
  const [testTotal, setTestTotal] = useState<number>(() =>
    initialPhase === 'test' ? sessionCards.length : 0
  );
  const [testDone, setTestDone] = useState(0);
  const [missedItems, setMissedItems] = useState<TestQueueItem[]>([]);

  // Card interaction & Gamification state
  const [isFlipped, setIsFlipped] = useState(false);
  const [peekKana, setPeekKana] = useState(false);
  const [selectedQuizOption, setSelectedQuizOption] = useState<string | null>(null);
  const [quizOutcome, setQuizOutcome] = useState<'correct' | 'wrong' | null>(null);
  const [typedKanji, setTypedKanji] = useState('');
  const [writeChecked, setWriteChecked] = useState<'exact' | 'wrong' | null>(null);
  const [showSketchPad, setShowSketchPad] = useState(false);
  const [sketchSnapshot, setSketchSnapshot] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [swipeAnim, setSwipeAnim] = useState<'left' | 'right' | null>(null);

  const [sessionXp, setSessionXp] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [stageCompletedRecorded, setStageCompletedRecorded] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  const cardMap = useMemo(() => new Map(allCards.map((c) => [c.id, c])), [allCards]);

  const activeLearnQueue = useMemo(
    () => learnQueue.filter((id) => cardMap.has(id)),
    [learnQueue, cardMap]
  );

  const activeTestQueue = useMemo(
    () => testQueue.filter((item) => cardMap.has(item.cardId)),
    [testQueue, cardMap]
  );

  const currentTestItem = activeTestQueue[0] || null;
  const currentCard: Card | null =
    phase === 'learn'
      ? activeLearnQueue[0]
        ? cardMap.get(activeLearnQueue[0]) || null
        : null
      : currentTestItem
        ? cardMap.get(currentTestItem.cardId) || null
        : null;

  const resetCardInteraction = useCallback(() => {
    setIsFlipped(false);
    setPeekKana(false);
    setSelectedQuizOption(null);
    setQuizOutcome(null);
    setTypedKanji('');
    setWriteChecked(null);
    setSketchSnapshot(null);
    setSwipeAnim(null);
    setDragOffsetX(0);
  }, []);

  const switchPhase = useCallback(
    (nextPhase: StudyPhase) => {
      setPhase(nextPhase);
      resetCardInteraction();
      setShowConfetti(false);
      if (nextPhase === 'learn') {
        const ids = sessionCards.map((c) => c.id);
        setLearnQueue(ids);
        setLearnHistory([]);
        setLearnTotal(ids.length);
        setLearnDone(0);
      } else {
        const items = buildTestItems(testDirection);
        setTestQueue(items);
        setTestTotal(items.length);
        setTestDone(0);
        setMissedItems([]);
      }
    },
    [sessionCards, buildTestItems, testDirection, resetCardInteraction]
  );

  const handleChangeTestDirection = (nextDir: TestDirection) => {
    setTestDirection(nextDir);
    onUpdateSettings({ testDirection: nextDir });
    if (phase === 'test') {
      const items = buildTestItems(nextDir);
      setTestQueue(items);
      setTestTotal(items.length);
      setTestDone(0);
      setMissedItems([]);
      resetCardInteraction();
    }
  };

  const playCurrentAudio = useCallback(
    async (card: Card) => {
      setIsSpeaking(true);
      try {
        await onSpeak(card.kanji || card.reading);
      } finally {
        setIsSpeaking(false);
      }
    },
    [onSpeak]
  );

  // Proactively warm upcoming stage audio so playback feels instantaneous (<15ms)
  useEffect(() => {
    if (!currentCard) return;
    const upcomingTexts: string[] = [currentCard.kanji || currentCard.reading];
    const currentExamples = getCardExamples(currentCard);
    if (currentExamples[0]?.ja) {
      upcomingTexts.push(currentExamples[0].ja);
    }

    if (phase === 'learn') {
      for (const id of activeLearnQueue.slice(1, 4)) {
        const c = cardMap.get(id);
        if (c) upcomingTexts.push(c.kanji || c.reading);
      }
    } else {
      for (const item of activeTestQueue.slice(1, 4)) {
        const c = cardMap.get(item.cardId);
        if (c) upcomingTexts.push(c.kanji || c.reading);
      }
    }

    prefetchJapaneseAudio(
      upcomingTexts,
      settings.geminiApiKey,
      settings.ttsMode,
      settings.ttsVoice
    );
  }, [
    phase,
    currentCard?.id,
    activeLearnQueue,
    activeTestQueue,
    cardMap,
    settings.geminiApiKey,
    settings.ttsMode,
    settings.ttsVoice,
  ]);

  // Auto-play audio automatically on 'listen' challenges
  useEffect(() => {
    if (phase === 'test' && currentTestItem?.variant === 'listen' && currentCard && !isFlipped) {
      void playCurrentAudio(currentCard);
    }
  }, [phase, currentTestItem?.variant, currentCard?.id, isFlipped, playCurrentAudio]);

  // Build 4-choice Uzbek quiz options for recognition/listening challenges
  const quizOptions = useMemo(() => {
    if (!currentCard || allCards.length < 4) return null;
    if (phase !== 'test' || !currentTestItem || currentTestItem.variant === 'meaning_to_kanji') {
      return null;
    }

    const sameDeckPool = allCards.filter(
      (c) =>
        c.id !== currentCard.id &&
        c.meaning.trim() &&
        c.meaning.trim().toLowerCase() !== currentCard.meaning.trim().toLowerCase() &&
        (c.deck || 'Umumiy') === (currentCard.deck || 'Umumiy')
    );
    const otherPool = allCards.filter(
      (c) =>
        c.id !== currentCard.id &&
        c.meaning.trim() &&
        c.meaning.trim().toLowerCase() !== currentCard.meaning.trim().toLowerCase() &&
        (c.deck || 'Umumiy') !== (currentCard.deck || 'Umumiy')
    );

    const distractorCandidates = [
      ...deterministicShuffle(sameDeckPool, `${currentCard.id}:deck`),
      ...deterministicShuffle(otherPool, `${currentCard.id}:other`),
    ];

    const seenMeanings = new Set<string>([currentCard.meaning.trim().toLowerCase()]);
    const distractors: Card[] = [];
    for (const cand of distractorCandidates) {
      const mKey = cand.meaning.trim().toLowerCase();
      if (!seenMeanings.has(mKey)) {
        seenMeanings.add(mKey);
        distractors.push(cand);
        if (distractors.length === 3) break;
      }
    }

    if (distractors.length < 3) return null;
    const rawOptions = [
      { id: currentCard.id, meaning: currentCard.meaning, isCorrect: true },
      ...distractors.map((d) => ({
        id: d.id,
        meaning: d.meaning,
        isCorrect: false,
      })),
    ];
    return deterministicShuffle(rawOptions, `${currentCard.id}:${testDone}`);
  }, [currentCard, allCards, phase, currentTestItem, testDone]);

  const flipCard = useCallback(
    (nextState?: boolean) => {
      if (!currentCard) return;
      const targetFlipped = nextState !== undefined ? nextState : !isFlipped;
      setIsFlipped(targetFlipped);
      if (targetFlipped && settings.autoPlay) {
        void playCurrentAudio(currentCard);
      }
    },
    [currentCard, isFlipped, settings.autoPlay, playCurrentAudio]
  );

  const handleSelectQuizOption = (optionId: string, isCorrect: boolean) => {
    if (!currentCard || selectedQuizOption) return;
    setSelectedQuizOption(optionId);
    setQuizOutcome(isCorrect ? 'correct' : 'wrong');

    if (isCorrect) {
      const nextCombo = combo + 1;
      const nextMax = Math.max(maxCombo, nextCombo);
      const gained = 12 + Math.min(18, nextCombo * 2);
      setCombo(nextCombo);
      setMaxCombo(nextMax);
      setCorrectCount((c) => c + 1);
      setSessionXp((x) => x + gained);
      onRecordProgress({ xpGain: gained, comboAchieved: nextCombo });
    } else {
      setCombo(0);
    }

    // Reveal full card back with audio so the user reinforces reading + natural sentence
    setTimeout(() => {
      flipCard(true);
    }, 340);
  };

  // Learn Mode Handlers
  const handleLearnNext = useCallback(
    (deferToEnd = false) => {
      if (!currentCard || swipeAnim) return;
      setSwipeAnim(deferToEnd ? 'left' : 'right');

      setTimeout(() => {
        if (!deferToEnd) {
          const wasNew = currentCard.status === 'new';
          onMarkLearned(currentCard.id);
          const gained = 10;
          setSessionXp((x) => x + gained);
          onRecordProgress({
            xpGain: gained,
            learnedDelta: wasNew ? 1 : 0,
          });
        }

        setLearnQueue((prev) => {
          const rest = prev.slice(1);
          if (deferToEnd && rest.length > 0) {
            return [...rest, currentCard.id];
          }
          if (deferToEnd && rest.length === 0) {
            setShowConfetti(true);
            return [];
          }
          setLearnDone((d) => d + 1);
          if (rest.length === 0) {
            setShowConfetti(true);
            if (!stageCompletedRecorded) {
              setStageCompletedRecorded(true);
              onRecordProgress({
                xpGain: 25,
                lessonCompleted: true,
                completedStageKey: stageKey || undefined,
              });
              setSessionXp((x) => x + 25);
            }
          }
          return rest;
        });

        if (!deferToEnd) {
          setLearnHistory((prev) => [...prev, currentCard.id]);
        }

        resetCardInteraction();
      }, 170);
    },
    [
      currentCard,
      swipeAnim,
      onMarkLearned,
      onRecordProgress,
      stageCompletedRecorded,
      stageKey,
      resetCardInteraction,
    ]
  );

  const handleLearnPrev = useCallback(() => {
    if (learnHistory.length === 0 || swipeAnim) return;
    const prevId = learnHistory[learnHistory.length - 1];
    setLearnHistory((h) => h.slice(0, -1));
    setLearnQueue((q) => [prevId, ...q]);
    setLearnDone((d) => Math.max(0, d - 1));
    resetCardInteraction();
  }, [learnHistory, swipeAnim, resetCardInteraction]);

  // Write Kanji verification
  const handleCheckWrittenKanji = useCallback(() => {
    if (!currentCard || isFlipped) return;
    const normalizedInput = typedKanji.trim().replace(/\s+/g, '');
    const normalizedTarget = currentCard.kanji.trim().replace(/\s+/g, '');
    if (normalizedInput) {
      const exact = normalizedInput === normalizedTarget;
      setWriteChecked(exact ? 'exact' : 'wrong');
      if (exact) {
        const nextCombo = combo + 1;
        const gained = 18 + Math.min(20, nextCombo * 2);
        setCombo(nextCombo);
        setMaxCombo((m) => Math.max(m, nextCombo));
        setCorrectCount((c) => c + 1);
        setSessionXp((x) => x + gained);
        onRecordProgress({ xpGain: gained, comboAchieved: nextCombo });
      } else {
        setCombo(0);
      }
    } else {
      setWriteChecked(null);
    }
    flipCard(true);
  }, [currentCard, isFlipped, typedKanji, combo, onRecordProgress, flipCard]);

  // SM-2 Rating Handler
  const handleRateTest = useCallback(
    (rating: ReviewRating) => {
      if (!currentCard || !currentTestItem || swipeAnim) return;

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(rating === 1 ? [16, 24, 16] : 12);
      }

      // Award XP if user skipped quiz/didn't already get quiz credit on this card
      if (!quizOutcome && writeChecked !== 'exact') {
        if (rating >= 3) {
          const nextCombo = combo + 1;
          const gained = rating === 4 ? 16 : 12;
          setCombo(nextCombo);
          setMaxCombo((m) => Math.max(m, nextCombo));
          setCorrectCount((c) => c + 1);
          setSessionXp((x) => x + gained);
          onRecordProgress({ xpGain: gained, comboAchieved: nextCombo });
        } else {
          setCombo(0);
          onRecordProgress({ xpGain: 4 });
          setSessionXp((x) => x + 4);
        }
      } else if (rating === 1 && quizOutcome === 'correct') {
        setCombo(0);
      }

      setSwipeAnim(rating === 1 ? 'left' : 'right');

      setTimeout(() => {
        onReviewCard(currentCard.id, rating);

        if (rating === 1) {
          setMissedItems((prev) => [...prev, currentTestItem]);
        }

        setTestQueue((prev) => {
          const rest = prev.slice(1);
          if (rest.length === 0) {
            setShowConfetti(true);
            if (!stageCompletedRecorded) {
              setStageCompletedRecorded(true);
              const bonus = isCheckpoint ? 45 : 30;
              onRecordProgress({
                xpGain: bonus,
                lessonCompleted: true,
                completedStageKey: stageKey || undefined,
              });
              setSessionXp((x) => x + bonus);
            }
          }
          return rest;
        });
        setTestDone((d) => d + 1);
        resetCardInteraction();
      }, 170);
    },
    [
      currentCard,
      currentTestItem,
      swipeAnim,
      quizOutcome,
      writeChecked,
      combo,
      isCheckpoint,
      stageCompletedRecorded,
      stageKey,
      onRecordProgress,
      onReviewCard,
      resetCardInteraction,
    ]
  );

  // Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (!currentCard) return;

      if (isInput) {
        if (
          e.key === 'Enter' &&
          phase === 'test' &&
          currentTestItem?.variant === 'meaning_to_kanji' &&
          !isFlipped
        ) {
          e.preventDefault();
          handleCheckWrittenKanji();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        flipCard();
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        void playCurrentAudio(currentCard);
      } else if (phase === 'learn') {
        if (e.key === 'ArrowRight' || (e.key === 'Enter' && isFlipped)) {
          e.preventDefault();
          handleLearnNext(false);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleLearnPrev();
        }
      } else if (phase === 'test' && isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRateTest(Number(e.key) as ReviewRating);
      } else if (phase === 'test' && isFlipped && e.key === 'Enter' && quizOutcome === 'correct') {
        e.preventDefault();
        handleRateTest(3);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentCard,
    phase,
    currentTestItem,
    isFlipped,
    quizOutcome,
    flipCard,
    playCurrentAudio,
    handleLearnNext,
    handleLearnPrev,
    handleRateTest,
    handleCheckWrittenKanji,
  ]);

  // Touch swipe handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || !isFlipped) return;
    const dx = e.touches[0].clientX - touchStartRef.current.x;
    const dy = e.touches[0].clientY - touchStartRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 12) {
      setDragOffsetX(Math.max(-90, Math.min(90, dx)));
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current) return;
    if (isFlipped && Math.abs(dragOffsetX) > 65) {
      if (phase === 'learn') {
        handleLearnNext(dragOffsetX < 0);
      } else {
        handleRateTest(dragOffsetX > 0 ? 3 : 1);
      }
    }
    touchStartRef.current = null;
    setDragOffsetX(0);
  };

  const progressTotal = phase === 'learn' ? learnTotal : testTotal;
  const progressDone = phase === 'learn' ? learnDone : testDone;
  const progressPct =
    progressTotal > 0 ? Math.min(100, Math.round((progressDone / progressTotal) * 100)) : 100;

  const isSpeedSlow = settings.ttsSpeed === 0.85;
  const cardExamples: ExampleSentence[] = currentCard ? getCardExamples(currentCard) : [];
  const mainExample = cardExamples[0] || null;

  // =======================================================================
  // SESSION VICTORY SCREEN
  // =======================================================================
  if (!currentCard) {
    const accuracyPct =
      testTotal > 0 ? Math.max(0, Math.round((correctCount / testTotal) * 100)) : 100;

    return (
      <div className="max-w-lg mx-auto py-8 animate-pop-in relative overflow-hidden">
        {showConfetti && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-44 overflow-hidden">
            {Array.from({ length: 16 }).map((_, i) => (
              <span
                key={i}
                className="animate-confetti absolute w-2.5 h-2.5 rounded-full"
                style={{
                  left: `${6 + ((i * 6.2) % 90)}%`,
                  top: `${(i % 4) * 8}px`,
                  backgroundColor: ['#52B788', '#E0A458', '#74C69D', '#D97757'][i % 4],
                  animationDelay: `${(i % 5) * 0.1}s`,
                }}
              />
            ))}
          </div>
        )}

        <div className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] p-6 sm:p-8 text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#2F6F4E]/12 dark:bg-[#52B788]/16 border border-[#2F6F4E]/25 dark:border-[#52B788]/25 flex items-center justify-center text-[#2F6F4E] dark:text-[#52B788]">
            <Award className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[#2F6F4E] dark:text-[#52B788]">
              {phase === 'learn' ? 'O‘rganish bosqichi yakunlandi' : 'Sinov muvaffaqiyatli tugadi'}
            </div>
            <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
            <p className="text-sm text-[#5E675D] dark:text-[#95A399] leading-relaxed">
              {getSessionCompleteMessage()}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
              <div className="tabular-nums text-xl font-bold text-[#2F6F4E] dark:text-[#52B788]">
                +{sessionXp}
              </div>
              <div className="text-[11px] font-medium text-[#5E675D] dark:text-[#95A399]">
                XP olindi
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
              <div className="tabular-nums text-xl font-bold text-[#C87A2B] dark:text-[#E0A458]">
                {maxCombo}x
              </div>
              <div className="text-[11px] font-medium text-[#5E675D] dark:text-[#95A399]">
                Eng yuqori Combo
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
              <div className="tabular-nums text-xl font-bold">
                {phase === 'learn' ? `${learnDone}` : `${accuracyPct}%`}
              </div>
              <div className="text-[11px] font-medium text-[#5E675D] dark:text-[#95A399]">
                {phase === 'learn' ? 'O‘rganildi' : 'Aniqlik'}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            {phase === 'learn' && (
              <button
                type="button"
                onClick={() => switchPhase('test')}
                className="w-full py-3.5 px-5 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
              >
                <GraduationCap className="w-4 h-4" />
                Endi Sinovdan o‘ting (2 tomonlama Test)
              </button>
            )}

            {phase === 'test' && missedItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTestQueue(missedItems);
                  setTestTotal(missedItems.length);
                  setTestDone(0);
                  setMissedItems([]);
                  setShowConfetti(false);
                  resetCardInteraction();
                }}
                className="w-full py-3 px-5 rounded-xl bg-[#C87A2B]/14 hover:bg-[#C87A2B]/22 text-[#925413] dark:text-[#E0A458] border border-[#C87A2B]/30 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                Xato qilingan {missedItems.length} ta so‘zni qayta mashq qilish
              </button>
            )}

            {onNextStage && nextStageTitle && phase === 'test' && (
              <button
                type="button"
                onClick={onNextStage}
                className="w-full py-3.5 px-5 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
              >
                <Sparkles className="w-4 h-4" />
                Keyingi bosqich: {nextStageTitle}
              </button>
            )}

            <button
              type="button"
              onClick={onExit}
              className="w-full py-3 px-5 rounded-xl bg-black/[0.05] dark:bg-white/[0.07] hover:bg-black/[0.09] dark:hover:bg-white/[0.12] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Yo‘lga qaytish
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isMeaningToKanji =
    phase === 'test' && currentTestItem?.variant === 'meaning_to_kanji';
  const isListenChallenge =
    phase === 'test' && currentTestItem?.variant === 'listen';

  // =======================================================================
  // ACTIVE LESSON CARD STUDIO
  // =======================================================================
  return (
    <div className="max-w-2xl mx-auto space-y-3.5 animate-pop-in pb-4">
      {/* Top Studio Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] text-xs font-semibold hover:border-[#2F6F4E]/40 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Yo‘l
        </button>

        {/* Phase Toggle (Learn / Test) */}
        <div className="inline-flex items-center p-0.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => switchPhase('learn')}
            className={`px-2.5 py-1 rounded-[9px] text-xs font-semibold inline-flex items-center gap-1 transition-all ${
              phase === 'learn'
                ? 'bg-[#FFFDF9] dark:bg-[#1E2723] text-[#2F6F4E] dark:text-[#52B788] shadow-sm'
                : 'text-[#5E675D] dark:text-[#95A399]'
            }`}
          >
            <BookOpenCheck className="w-3.5 h-3.5" />
            O‘rganish
          </button>
          <button
            type="button"
            onClick={() => switchPhase('test')}
            className={`px-2.5 py-1 rounded-[9px] text-xs font-semibold inline-flex items-center gap-1 transition-all ${
              phase === 'test'
                ? 'bg-[#FFFDF9] dark:bg-[#1E2723] text-[#2F6F4E] dark:text-[#52B788] shadow-sm'
                : 'text-[#5E675D] dark:text-[#95A399]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Sinov
          </button>
        </div>

        {/* Live Combo + Speed */}
        <div className="flex items-center gap-1.5">
          {combo > 0 && (
            <div className="tabular-nums inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-[#C87A2B]/15 dark:bg-[#E0A458]/18 text-[#925413] dark:text-[#E0A458] text-xs font-bold">
              <Flame className="w-3.5 h-3.5 fill-current" />
              {combo}x
            </div>
          )}
          <button
            type="button"
            onClick={() => onUpdateSettings({ ttsSpeed: isSpeedSlow ? 1 : 0.85 })}
            title="Talaffuz tezligi"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
              isSpeedSlow
                ? 'bg-[#C87A2B]/14 border-[#C87A2B]/35 text-[#925413] dark:text-[#E0A458]'
                : 'bg-[#FFFDF9] dark:bg-[#161D1A] border-black/[0.08] dark:border-white/[0.08] text-[#5E675D] dark:text-[#95A399]'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            {isSpeedSlow ? '0.85x' : '1x'}
          </button>
        </div>
      </div>

      {/* Progress Bar & Title */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-[#5E675D] dark:text-[#95A399]">
          <span className="font-medium truncate pr-2">{title}</span>
          <div className="flex items-center gap-2 shrink-0 tabular-nums">
            <span className="text-[#2F6F4E] dark:text-[#52B788] font-bold">+{sessionXp} XP</span>
            <span>
              {Math.min(progressDone + 1, Math.max(1, progressTotal))} / {progressTotal}
            </span>
          </div>
        </div>
        <div className="w-full h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#2F6F4E] to-[#52B788] transition-all duration-300 rounded-full"
            style={{ width: `${Math.max(4, progressPct)}%` }}
          />
        </div>
      </div>

      {/* Test Direction Pill (Test mode only) */}
      {phase === 'test' && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center gap-1.5 text-xs text-[#5E675D] dark:text-[#95A399]">
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
            <span>
              {isListenChallenge
                ? 'Ovoz → Ma’no (Eshitib tushunish)'
                : isMeaningToKanji
                  ? 'かな + Ma’no → Kanji yozish'
                  : 'Kanji → Ma’no (Tanib olish)'}
            </span>
          </div>
          <select
            value={testDirection}
            onChange={(e) => handleChangeTestDirection(e.target.value as TestDirection)}
            aria-label="Test yo‘nalishi"
            className="text-xs font-semibold bg-[#EDE9DF] dark:bg-[#1E2723] px-2.5 py-1 rounded-lg border border-black/[0.06] dark:border-white/[0.08] focus:outline-none"
          >
            <option value="both">2 tomonlama</option>
            <option value="kanji_to_meaning">Kanji → Ma’no</option>
            <option value="meaning_to_kanji">Ma’no → Kanji</option>
          </select>
        </div>
      )}

      {/* Main Interactive Zen Card */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`perspective-1200 transition-transform duration-150 ${
          swipeAnim === 'left'
            ? 'animate-swipe-left'
            : swipeAnim === 'right'
              ? 'animate-swipe-right'
              : ''
        }`}
        style={
          dragOffsetX !== 0
            ? { transform: `translateX(${dragOffsetX}px) rotate(${dragOffsetX * 0.04}deg)` }
            : undefined
        }
      >
        <div
          className={`relative w-full transition-transform duration-500 preserve-3d ${
            isFlipped ? 'rotate-y-180' : ''
          }`}
        >
          {/* ======================== FRONT FACE ======================== */}
          <div
            onClick={() => {
              if (!isFlipped && !isMeaningToKanji && !quizOptions) {
                flipCard(true);
              }
            }}
            className={`zen-card w-full min-h-[340px] rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] p-5 sm:p-7 flex flex-col justify-between backface-hidden ${
              isFlipped ? 'pointer-events-none absolute inset-0' : 'relative'
            }`}
          >
            {/* Card Header Row */}
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#EDE9DF] dark:bg-[#1E2723] text-[#5E675D] dark:text-[#95A399]">
                {currentCard.deck || 'Umumiy'}
              </span>

              <div className="flex items-center gap-1.5">
                <CopyButton text={currentCard.kanji} iconOnly />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void playCurrentAudio(currentCard);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    isSpeaking
                      ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311]'
                      : 'bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] hover:bg-[#2F6F4E]/20'
                  }`}
                >
                  <Volume2 className={`w-3.5 h-3.5 ${isSpeaking ? 'animate-pulse' : ''}`} />
                  Tinglash
                </button>
              </div>
            </div>

            {/* Card Front Center Body */}
            {isMeaningToKanji ? (
              <div className="my-4 space-y-4">
                <div className="text-center space-y-2">
                  <div className="text-2xl sm:text-3xl font-bold tracking-tight">
                    {currentCard.meaning}
                  </div>
                  {currentCard.reading && (
                    <div className="font-jp text-lg font-semibold text-[#2F6F4E] dark:text-[#52B788]">
                      {currentCard.reading}
                    </div>
                  )}
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  className="space-y-2.5 max-w-md mx-auto"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={typedKanji}
                      onChange={(e) => setTypedKanji(e.target.value)}
                      placeholder="Kanjini yozing (Enter)..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.08] dark:border-white/[0.1] font-jp text-lg text-center font-bold focus:outline-none focus:ring-2 focus:ring-[#2F6F4E] dark:focus:ring-[#52B788]"
                    />
                    <button
                      type="button"
                      onClick={handleCheckWrittenKanji}
                      className="px-4 py-2.5 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-xs shrink-0"
                    >
                      Tekshirish
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowSketchPad((s) => !s)}
                    className="w-full py-2 px-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] hover:bg-black/[0.07] dark:hover:bg-white/[0.09] text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-[#5E675D] dark:text-[#95A399]"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    {showSketchPad ? 'Chizish taxtasini yopish' : 'Qo‘lda chizib mashq qilish'}
                  </button>

                  {showSketchPad && (
                    <KanjiSketchPad
                      resetTrigger={currentCard.id}
                      onSnapshotChange={setSketchSnapshot}
                      onFirstStroke={() => onRecordProgress({ sketchUsed: true })}
                    />
                  )}
                </div>
              </div>
            ) : isListenChallenge ? (
              <div className="my-5 space-y-5 text-center">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void playCurrentAudio(currentCard);
                  }}
                  className="mx-auto w-20 h-20 rounded-full bg-[#2F6F4E]/14 dark:bg-[#52B788]/18 border-2 border-[#2F6F4E]/35 dark:border-[#52B788]/40 flex flex-col items-center justify-center gap-1 text-[#2F6F4E] dark:text-[#52B788] hover:scale-105 active:scale-95 transition-transform"
                >
                  <Headphones className={`w-7 h-7 ${isSpeaking ? 'animate-pulse' : ''}`} />
                  <span className="text-[10px] font-bold uppercase">Eshiting</span>
                </button>
                <p className="text-xs text-[#5E675D] dark:text-[#95A399]">
                  Eshitilgan yaponcha so‘zning ma’nosini tanlang
                </p>

                {quizOptions && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left"
                  >
                    {quizOptions.map((opt) => {
                      const isChosen = selectedQuizOption === opt.id;
                      const showResult = selectedQuizOption !== null;
                      let btnStyle =
                        'bg-[#EDE9DF]/65 dark:bg-[#101613] border-black/[0.08] dark:border-white/[0.09] hover:border-[#2F6F4E]/50';
                      if (showResult) {
                        if (opt.isCorrect) {
                          btnStyle =
                            'bg-[#2F6F4E]/16 dark:bg-[#52B788]/20 border-[#2F6F4E] dark:border-[#52B788] text-[#1E4F35] dark:text-[#D5F2E3]';
                        } else if (isChosen) {
                          btnStyle =
                            'bg-[#c93b32]/14 border-[#c93b32] text-[#a1261e] dark:text-[#ff7a70]';
                        } else {
                          btnStyle = 'opacity-45 bg-[#EDE9DF]/40 dark:bg-[#101613] border-transparent';
                        }
                      }
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={selectedQuizOption !== null}
                          onClick={() => handleSelectQuizOption(opt.id, opt.isCorrect)}
                          className={`p-3 rounded-2xl border text-xs sm:text-sm font-semibold transition-all text-left flex items-center justify-between gap-2 ${btnStyle}`}
                        >
                          <span className="line-clamp-2">{opt.meaning}</span>
                          {showResult && opt.isCorrect && (
                            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#2F6F4E] dark:text-[#52B788]" />
                          )}
                          {showResult && isChosen && !opt.isCorrect && (
                            <XCircle className="w-4 h-4 shrink-0 text-[#c93b32]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="my-4 space-y-5 text-center">
                <div className="space-y-2">
                  <div className="font-jp text-5xl sm:text-6xl font-black tracking-tight leading-tight">
                    {currentCard.kanji}
                  </div>

                  {currentCard.reading && (
                    <div>
                      {phase === 'learn' ? (
                        settings.showReading && (
                          <div className="font-jp text-lg font-medium text-[#2F6F4E] dark:text-[#52B788]">
                            {currentCard.reading}
                          </div>
                        )
                      ) : peekKana ? (
                        <div className="font-jp text-lg font-medium text-[#2F6F4E] dark:text-[#52B788]">
                          {currentCard.reading}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPeekKana(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#5E675D] dark:text-[#95A399] hover:text-[#2F6F4E] dark:hover:text-[#52B788] px-2.5 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.05]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          かな ko‘rsatish
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Smart 4-Choice Quiz on Kanji -> Meaning */}
                {phase === 'test' && quizOptions && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left"
                  >
                    {quizOptions.map((opt) => {
                      const isChosen = selectedQuizOption === opt.id;
                      const showResult = selectedQuizOption !== null;
                      let btnStyle =
                        'bg-[#EDE9DF]/65 dark:bg-[#101613] border-black/[0.08] dark:border-white/[0.09] hover:border-[#2F6F4E]/50';
                      if (showResult) {
                        if (opt.isCorrect) {
                          btnStyle =
                            'bg-[#2F6F4E]/16 dark:bg-[#52B788]/20 border-[#2F6F4E] dark:border-[#52B788] text-[#1E4F35] dark:text-[#D5F2E3]';
                        } else if (isChosen) {
                          btnStyle =
                            'bg-[#c93b32]/14 border-[#c93b32] text-[#a1261e] dark:text-[#ff7a70]';
                        } else {
                          btnStyle = 'opacity-45 bg-[#EDE9DF]/40 dark:bg-[#101613] border-transparent';
                        }
                      }
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={selectedQuizOption !== null}
                          onClick={() => handleSelectQuizOption(opt.id, opt.isCorrect)}
                          className={`p-3 rounded-2xl border text-xs sm:text-sm font-semibold transition-all text-left flex items-center justify-between gap-2 ${btnStyle}`}
                        >
                          <span className="line-clamp-2">{opt.meaning}</span>
                          {showResult && opt.isCorrect && (
                            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#2F6F4E] dark:text-[#52B788]" />
                          )}
                          {showResult && isChosen && !opt.isCorrect && (
                            <XCircle className="w-4 h-4 shrink-0 text-[#c93b32]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Card Front Footer */}
            <div className="pt-2 flex items-center justify-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  flipCard(true);
                }}
                className="w-full py-3 rounded-2xl bg-[#EDE9DF] dark:bg-[#1E2723] hover:bg-[#E2DDD0] dark:hover:bg-[#26332D] text-xs sm:text-sm font-semibold text-[#1E241E] dark:text-[#EDF1EC] transition-colors"
              >
                {phase === 'learn'
                  ? 'Ma’no, hikoya va tabiiy gapni ko‘rish (Space)'
                  : 'Javob va izohni ochish (Space)'}
              </button>
            </div>
          </div>

          {/* ======================== BACK FACE ======================== */}
          <div
            className={`zen-card w-full min-h-[340px] rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.09] p-5 sm:p-7 flex flex-col justify-between gap-4 backface-hidden rotate-y-180 ${
              !isFlipped ? 'pointer-events-none absolute inset-0' : 'relative'
            }`}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-jp text-3xl sm:text-4xl font-black tracking-tight">
                    {currentCard.kanji}
                  </span>
                  {currentCard.reading && (
                    <span className="font-jp text-base sm:text-lg font-semibold text-[#2F6F4E] dark:text-[#52B788]">
                      {currentCard.reading}
                    </span>
                  )}
                </div>
                <div className="text-lg sm:text-xl font-bold mt-1">{currentCard.meaning}</div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <CopyButton text={`${currentCard.kanji} (${currentCard.reading}) — ${currentCard.meaning}`} iconOnly />
                <button
                  type="button"
                  onClick={() => void playCurrentAudio(currentCard)}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                    isSpeaking
                      ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311]'
                      : 'bg-[#2F6F4E]/14 dark:bg-[#52B788]/18 text-[#2F6F4E] dark:text-[#52B788]'
                  }`}
                  aria-label="Talaffuzni tinglash"
                >
                  <Volume2 className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Feedback Banner for Quiz or Written Check */}
            {(quizOutcome || writeChecked || sketchSnapshot) && (
              <div
                className={`p-3 rounded-2xl border flex items-center justify-between gap-3 text-xs font-semibold ${
                  quizOutcome === 'correct' || writeChecked === 'exact'
                    ? 'bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 border-[#2F6F4E]/30 text-[#1E4F35] dark:text-[#D5F2E3]'
                    : quizOutcome === 'wrong' || writeChecked === 'wrong'
                      ? 'bg-[#c93b32]/10 border-[#c93b32]/30 text-[#a1261e] dark:text-[#ff7a70]'
                      : 'bg-[#EDE9DF]/70 dark:bg-[#101613] border-black/[0.06] dark:border-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {quizOutcome === 'correct' || writeChecked === 'exact' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 shrink-0 opacity-75" />
                  )}
                  <span>
                    {quizOutcome === 'correct'
                      ? 'To‘g‘ri topdingiz! Xotira muddatini belgilang.'
                      : quizOutcome === 'wrong'
                        ? 'Xato tanlandi — tabiiy gap va ma’nosini ko‘rib chiqing.'
                        : writeChecked === 'exact'
                          ? `Ajoyib! To‘liq to‘g‘ri yozdingiz: ${currentCard.kanji}`
                          : writeChecked === 'wrong'
                            ? `Siz yozdingiz: «${typedKanji}» • To‘g‘risi: ${currentCard.kanji}`
                            : 'Chizgan kanjingizni solishtiring'}
                  </span>
                </div>
                {sketchSnapshot && (
                  <img
                    src={sketchSnapshot}
                    alt="Chizilgan kanji"
                    className="w-12 h-10 object-contain rounded-lg bg-[#FFFDF9] dark:bg-[#1E2723] border border-black/10 dark:border-white/10"
                  />
                )}
              </div>
            )}

            {/* Natural Example Sentence */}
            {mainExample && (
              <div className="p-3.5 rounded-2xl bg-[#EDE9DF]/75 dark:bg-[#101613] border border-black/[0.06] dark:border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#2F6F4E] dark:text-[#52B788]">
                    <MessageSquareText className="w-3.5 h-3.5" />
                    Tabiiy gap
                  </span>
                  <div className="flex items-center gap-1">
                    <CopyButton text={mainExample.ja} iconOnly />
                    <button
                      type="button"
                      onClick={() => void onSpeak(mainExample.ja)}
                      className="px-2 py-1 rounded-lg bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788] text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Volume2 className="w-3 h-3" />
                      Gapni tinglash
                    </button>
                  </div>
                </div>
                <div className="font-jp text-sm sm:text-base font-medium leading-relaxed">
                  {highlightWordInSentence(mainExample.ja, currentCard.kanji)}
                </div>
                {mainExample.reading && (
                  <div className="font-jp text-xs text-[#5E675D] dark:text-[#95A399]">
                    {mainExample.reading}
                  </div>
                )}
                {mainExample.uz && (
                  <div className="text-xs sm:text-sm font-medium text-[#3B423B] dark:text-[#D1DCD4]">
                    «{mainExample.uz}»
                  </div>
                )}
              </div>
            )}

            {/* Mnemonic & Note */}
            {(currentCard.mnemonic || currentCard.note) && (
              <div className="grid grid-cols-1 gap-2 text-xs sm:text-sm">
                {currentCard.mnemonic && (
                  <div className="p-3 rounded-2xl bg-[#C87A2B]/8 dark:bg-[#E0A458]/10 border border-[#C87A2B]/20 dark:border-[#E0A458]/20 flex items-start gap-2">
                    <Lightbulb className="w-4 h-4 text-[#C87A2B] dark:text-[#E0A458] shrink-0 mt-0.5" />
                    <p className="leading-relaxed text-[#3B423B] dark:text-[#DDE6DF]">
                      {currentCard.mnemonic}
                    </p>
                  </div>
                )}
                {currentCard.note && (
                  <div className="px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] text-xs text-[#5E675D] dark:text-[#95A399]">
                    {currentCard.note}
                  </div>
                )}
              </div>
            )}

            {/* Bottom Action Controls */}
            {phase === 'learn' ? (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleLearnPrev}
                  disabled={learnHistory.length === 0}
                  className="px-3 py-3 rounded-xl bg-black/[0.05] dark:bg-white/[0.07] disabled:opacity-35 text-xs font-semibold"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => handleLearnNext(true)}
                  className="flex-1 py-3 px-3 rounded-xl bg-[#C87A2B]/14 hover:bg-[#C87A2B]/22 text-[#925413] dark:text-[#E0A458] text-xs font-semibold"
                >
                  Keyinroqqa qo‘yish
                </button>
                <button
                  type="button"
                  onClick={() => handleLearnNext(false)}
                  className="flex-[1.6] py-3 px-4 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Check className="w-4 h-4" />
                  Tushundim (+10 XP)
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {RATING_CONFIG.map((cfg) => {
                  const preview = calculateSm2(currentCard, cfg.rating);
                  const isSuggested =
                    (quizOutcome === 'correct' && cfg.rating === 3) ||
                    (quizOutcome === 'wrong' && cfg.rating === 1);
                  return (
                    <button
                      key={cfg.rating}
                      type="button"
                      onClick={() => handleRateTest(cfg.rating)}
                      className={`py-2.5 px-2.5 rounded-xl border text-center transition-all active:scale-95 ${
                        cfg.colorClass
                      } ${isSuggested ? 'ring-2 ring-[#2F6F4E] dark:ring-[#52B788]' : ''}`}
                    >
                      <div className="text-xs font-bold flex items-center justify-center gap-1">
                        <span className="opacity-60 text-[10px]">[{cfg.keyHint}]</span>
                        {cfg.label}
                      </div>
                      <div className="text-[11px] opacity-80 tabular-nums mt-0.5">
                        {preview.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Keyboard Shortcut Hint on Desktop */}
      <div className="hidden sm:flex items-center justify-center gap-4 text-[11px] text-[#5E675D] dark:text-[#95A399]">
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08]">Space</kbd> O‘girish
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08]">A</kbd> Ovoz
        </span>
        {phase === 'test' && (
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08]">1-4</kbd> Baholash
          </span>
        )}
      </div>
    </div>
  );
}
