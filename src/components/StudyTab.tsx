import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Gauge,
  GraduationCap,
  Layers,
  Lightbulb,
  MessageSquareText,
  Moon,
  PenTool,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import { getNightKnightQuote, getSessionCompleteMessage } from '../lib/humor';
import { calculateSm2, isCardDue } from '../lib/sm2';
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
import { EmptyState } from './EmptyState';
import { KanjiSketchPad } from './KanjiSketchPad';
import { NightKnightEmblem } from './KnightIcon';

interface StudyTabProps {
  cards: Card[];
  settings: UserSettings;
  todayReviews: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onMarkLearned: (cardId: string) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
  onSpeak: (text: string) => Promise<void>;
  onGoAdd: () => void;
  onOpenSettings: () => void;
  hasGoogleUser: boolean;
  onGoogleSignIn: () => void;
}

interface TestQueueItem {
  cardId: string;
  dir: Exclude<TestDirection, 'both'>;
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
      'bg-[#ff453a]/10 hover:bg-[#ff453a]/18 text-[#d70015] dark:text-[#ff6961] border-[#ff453a]/30',
  },
  {
    rating: 2,
    label: 'Qiyin',
    keyHint: '2',
    colorClass:
      'bg-[#ff9f0a]/12 hover:bg-[#ff9f0a]/20 text-[#b25000] dark:text-[#ffb340] border-[#ff9f0a]/30',
  },
  {
    rating: 3,
    label: 'Yaxshi',
    keyHint: '3',
    colorClass:
      'bg-[#30d158]/12 hover:bg-[#30d158]/20 text-[#248a3d] dark:text-[#30d158] border-[#30d158]/30',
  },
  {
    rating: 4,
    label: 'Oson',
    keyHint: '4',
    colorClass:
      'bg-[#0a84ff]/12 hover:bg-[#0a84ff]/20 text-[#007aff] dark:text-[#409cff] border-[#0a84ff]/30',
  },
];

const DECK_ICONS = [Shield, Zap, Moon, Compass, Layers];

function highlightWordInSentence(sentence: string, target: string) {
  const cleanTarget = target.trim();
  if (!cleanTarget || !sentence.includes(cleanTarget)) return sentence;
  const parts = sentence.split(cleanTarget);
  return parts.map((part, idx) => (
    <span key={idx}>
      {part}
      {idx < parts.length - 1 && (
        <span className="px-1 py-0.5 rounded bg-[#007aff]/12 dark:bg-[#0a84ff]/20 text-[#007aff] dark:text-[#409cff] font-bold">
          {cleanTarget}
        </span>
      )}
    </span>
  ));
}

export function StudyTab({
  cards,
  settings,
  todayReviews,
  onUpdateSettings,
  onMarkLearned,
  onReviewCard,
  onSpeak,
  onGoAdd,
  onOpenSettings,
  hasGoogleUser,
  onGoogleSignIn,
}: StudyTabProps) {
  // Multi-deck selection on Home Hub
  const [selectedDecks, setSelectedDecks] = useState<string[]>([]);
  const [sessionLimit, setSessionLimit] = useState<number>(0); // 0 = Hammasi
  const [customLimitText, setCustomLimitText] = useState<string>('');

  // Active Session State (null = Home Hub)
  const [activeDecks, setActiveDecks] = useState<string[] | null>(null);
  const [phase, setPhase] = useState<StudyPhase>('learn');

  // Learn Mode queue & history (completely separate from Test)
  const [learnQueue, setLearnQueue] = useState<string[]>([]);
  const [learnHistory, setLearnHistory] = useState<string[]>([]);
  const [learnTotal, setLearnTotal] = useState(0);
  const [learnDone, setLearnDone] = useState(0);
  const [learnFilter, setLearnFilter] = useState<'new_first' | 'all'>('new_first');

  // Test Mode queue (2-way + Long-term SRS without 4-word <1m trap)
  const [testDirection, setTestDirection] = useState<TestDirection>(
    settings.testDirection || 'both'
  );
  const [testQueue, setTestQueue] = useState<TestQueueItem[]>([]);
  const [testTotal, setTestTotal] = useState(0);
  const [testDone, setTestDone] = useState(0);
  const [missedItems, setMissedItems] = useState<TestQueueItem[]>([]);
  const [freeTestMode, setFreeTestMode] = useState(false);

  // Interactive Card Face State
  const [isFlipped, setIsFlipped] = useState(false);
  const [peekKana, setPeekKana] = useState(false);
  const [typedKanji, setTypedKanji] = useState('');
  const [writeChecked, setWriteChecked] = useState<'exact' | 'wrong' | null>(null);
  const [showSketchPad, setShowSketchPad] = useState(false);
  const [sketchSnapshot, setSketchSnapshot] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [swipeAnim, setSwipeAnim] = useState<'left' | 'right' | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const overallStats = useMemo(() => {
    const now = Date.now();
    const total = cards.length;
    const newCount = cards.filter((c) => c.status === 'new').length;
    const due = cards.filter((c) => isCardDue(c, now)).length;
    const dueReview = cards.filter((c) => c.status !== 'new' && isCardDue(c, now)).length;
    const learning = cards.filter((c) => c.status === 'learning').length;
    const longTerm = cards.filter((c) => c.status === 'mastered' || c.interval >= 14).length;
    const longTermPct = total > 0 ? Math.round((longTerm / total) * 100) : 0;
    return { total, newCount, due, dueReview, learning, longTerm, longTermPct };
  }, [cards]);

  const deckSummaries = useMemo(() => {
    const now = Date.now();
    const map = new Map<
      string,
      {
        name: string;
        total: number;
        newCount: number;
        due: number;
        longTerm: number;
      }
    >();

    for (const c of cards) {
      const deckName = c.deck || 'Umumiy';
      const entry = map.get(deckName) || {
        name: deckName,
        total: 0,
        newCount: 0,
        due: 0,
        longTerm: 0,
      };
      entry.total += 1;
      if (c.status === 'new') entry.newCount += 1;
      if (isCardDue(c, now)) entry.due += 1;
      if (c.status === 'mastered' || c.interval >= 14) entry.longTerm += 1;
      map.set(deckName, entry);
    }

    return Array.from(map.values()).sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  }, [cards]);

  const selectedDeckStats = useMemo(() => {
    if (selectedDecks.length === 0) return { total: 0, newCount: 0, due: 0 };
    const set = new Set(selectedDecks);
    const matching = cards.filter((c) => set.has(c.deck || 'Umumiy'));
    const now = Date.now();
    return {
      total: matching.length,
      newCount: matching.filter((c) => c.status === 'new').length,
      due: matching.filter((c) => isCardDue(c, now)).length,
    };
  }, [selectedDecks, cards]);

  const toggleDeckSelection = (deckName: string) => {
    setSelectedDecks((prev) =>
      prev.includes(deckName) ? prev.filter((d) => d !== deckName) : [...prev, deckName]
    );
  };

  const resetCardInteraction = () => {
    setIsFlipped(false);
    setPeekKana(false);
    setTypedKanji('');
    setWriteChecked(null);
    setSketchSnapshot(null);
    setSwipeAnim(null);
    setDragOffsetX(0);
  };

  const getPoolForDecks = useCallback(
    (decks: string[]) => {
      if (decks.includes('__ALL__') || decks.length === 0) return cards;
      const set = new Set(decks);
      return cards.filter((c) => set.has(c.deck || 'Umumiy'));
    },
    [cards]
  );

  const buildLearnQueue = useCallback(
    (decks: string[], filterMode: 'new_first' | 'all', limitCount: number) => {
      const pool = getPoolForDecks(decks);
      const newOnes = pool.filter((c) => c.status === 'new');
      const ordered =
        filterMode === 'new_first' && newOnes.length > 0
          ? newOnes
          : [...newOnes, ...pool.filter((c) => c.status !== 'new')];

      const sliced = limitCount > 0 ? ordered.slice(0, limitCount) : ordered;
      const ids = sliced.map((c) => c.id);

      setLearnQueue(ids);
      setLearnHistory([]);
      setLearnTotal(ids.length);
      setLearnDone(0);
      setShowConfetti(false);
      resetCardInteraction();
    },
    [getPoolForDecks]
  );

  const buildTestQueue = useCallback(
    (decks: string[], dir: TestDirection, freeMode: boolean, limitCount: number) => {
      const now = Date.now();
      const pool = getPoolForDecks(decks);
      const dueLearning = pool.filter((c) => c.status !== 'new' && isCardDue(c, now));
      const allDue = pool.filter((c) => isCardDue(c, now));

      let targetCards: Card[];
      if (freeMode) {
        targetCards = pool;
      } else if (dueLearning.length > 0) {
        targetCards = dueLearning;
      } else if (allDue.length > 0) {
        targetCards = allDue;
      } else {
        targetCards = pool;
      }

      const sliced = limitCount > 0 ? targetCards.slice(0, limitCount) : targetCards;
      const items: TestQueueItem[] = sliced.map((c, idx) => ({
        cardId: c.id,
        dir:
          dir === 'both'
            ? idx % 2 === 0
              ? 'kanji_to_meaning'
              : 'meaning_to_kanji'
            : dir,
      }));

      setTestQueue(items);
      setTestTotal(items.length);
      setTestDone(0);
      setMissedItems([]);
      setFreeTestMode(freeMode);
      setShowConfetti(false);
      resetCardInteraction();
    },
    [getPoolForDecks]
  );

  const startSession = (
    decks: string[],
    targetPhase: StudyPhase,
    freeTest = false,
    limitOverride?: number
  ) => {
    const limit = limitOverride ?? sessionLimit;
    setActiveDecks(decks);
    setPhase(targetPhase);
    if (targetPhase === 'learn') {
      const pool = getPoolForDecks(decks);
      const hasNew = pool.some((c) => c.status === 'new');
      const f = hasNew ? 'new_first' : 'all';
      setLearnFilter(f);
      buildLearnQueue(decks, f, limit);
    } else {
      buildTestQueue(decks, testDirection, freeTest, limit);
    }
  };

  const switchPhaseInsideSession = (nextPhase: StudyPhase) => {
    if (!activeDecks || nextPhase === phase) return;
    setPhase(nextPhase);
    if (nextPhase === 'learn') {
      const pool = getPoolForDecks(activeDecks);
      const f = pool.some((c) => c.status === 'new') ? 'new_first' : 'all';
      setLearnFilter(f);
      buildLearnQueue(activeDecks, f, sessionLimit);
    } else {
      buildTestQueue(activeDecks, testDirection, false, sessionLimit);
    }
  };

  const handleChangeTestDirection = (nextDir: TestDirection) => {
    setTestDirection(nextDir);
    onUpdateSettings({ testDirection: nextDir });
    if (activeDecks && phase === 'test') {
      buildTestQueue(activeDecks, nextDir, freeTestMode, sessionLimit);
    }
  };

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

  // Pre-warm audio cache in background for instant <15ms playback when flipped!
  useEffect(() => {
    if (!activeDecks || !currentCard) return;
    const upcomingTexts: string[] = [currentCard.kanji || currentCard.reading];
    if (phase === 'learn') {
      for (const id of activeLearnQueue.slice(1, 3)) {
        const c = cardMap.get(id);
        if (c) upcomingTexts.push(c.kanji || c.reading);
      }
    } else {
      for (const item of activeTestQueue.slice(1, 3)) {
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
    activeDecks,
    phase,
    currentCard?.id,
    activeLearnQueue,
    activeTestQueue,
    cardMap,
    settings.geminiApiKey,
    settings.ttsMode,
    settings.ttsVoice,
  ]);

  // Trigger Auto-ovoz immediately inside flip/reveal gesture!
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

  // Learn Mode Handlers (No <1m trap!)
  const handleLearnNext = useCallback(
    (deferToEnd = false) => {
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
          if (deferToEnd && rest.length === 0) {
            setShowConfetti(true);
            return [];
          }
          setLearnDone((d) => d + 1);
          if (rest.length === 0) setShowConfetti(true);
          return rest;
        });

        if (!deferToEnd) {
          setLearnHistory((prev) => [...prev, currentCard.id]);
        }

        resetCardInteraction();
      }, 170);
    },
    [currentCard, swipeAnim, onMarkLearned]
  );

  const handleLearnPrev = useCallback(() => {
    if (learnHistory.length === 0 || swipeAnim) return;
    const prevId = learnHistory[learnHistory.length - 1];
    setLearnHistory((h) => h.slice(0, -1));
    setLearnQueue((q) => [prevId, ...q]);
    setLearnDone((d) => Math.max(0, d - 1));
    resetCardInteraction();
  }, [learnHistory, swipeAnim]);

  // Test Mode Check (Direction B: Kana + Meaning -> Write Kanji)
  const handleCheckWrittenKanji = useCallback(() => {
    if (!currentCard || isFlipped) return;
    const normalizedInput = typedKanji.trim().replace(/\s+/g, '');
    const normalizedTarget = currentCard.kanji.trim().replace(/\s+/g, '');
    if (normalizedInput) {
      setWriteChecked(normalizedInput === normalizedTarget ? 'exact' : 'wrong');
    } else {
      setWriteChecked(null);
    }
    flipCard(true);
  }, [currentCard, isFlipped, typedKanji, flipCard]);

  // Test Mode Rating (Long-Term SM-2 without 4-word <1m loop!)
  const handleRateTest = useCallback(
    (rating: ReviewRating) => {
      if (!currentCard || !currentTestItem || swipeAnim) return;

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(rating === 1 ? [18, 28, 18] : 14);
      }

      setSwipeAnim(rating === 1 ? 'left' : 'right');

      setTimeout(() => {
        onReviewCard(currentCard.id, rating);

        if (rating === 1) {
          setMissedItems((prev) => [...prev, currentTestItem]);
        }

        setTestQueue((prev) => {
          const rest = prev.slice(1);
          if (rest.length === 0) setShowConfetti(true);
          return rest;
        });
        setTestDone((d) => d + 1);
        resetCardInteraction();
      }, 170);
    },
    [currentCard, currentTestItem, swipeAnim, onReviewCard]
  );

  // Keyboard shortcuts
  useEffect(() => {
    if (!activeDecks) return;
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
          currentTestItem?.dir === 'meaning_to_kanji' &&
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
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeDecks,
    currentCard,
    phase,
    currentTestItem,
    isFlipped,
    flipCard,
    playCurrentAudio,
    handleLearnNext,
    handleLearnPrev,
    handleRateTest,
    handleCheckWrittenKanji,
  ]);

  if (cards.length === 0) {
    return (
      <EmptyState
        onGoAdd={onGoAdd}
        onOpenSettings={onOpenSettings}
        hasGoogleUser={hasGoogleUser}
        onGoogleSignIn={onGoogleSignIn}
        humorEnabled={settings.humorEnabled}
      />
    );
  }

  const dailyGoal = Math.max(1, settings.dailyGoal || 150);
  const dailyPct = Math.min(100, Math.round((todayReviews / dailyGoal) * 100));
  const dailyQuote = getNightKnightQuote();

  // =========================================================================
  // VIEW 1: macOS HOME HUB (Overview Stats + Multi-Deck Selector + Clean Actions)
  // =========================================================================
  if (activeDecks === null) {
    return (
      <div className="space-y-5 animate-pop-in">
        {/* Summary Stats Card */}
        <section className="mac-card rounded-2xl bg-white dark:bg-[#181b22] border border-black/[0.07] dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
          {settings.humorEnabled && (
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-black/[0.06] dark:border-white/[0.07]">
              <div className="flex items-center gap-2 min-w-0">
                <NightKnightEmblem className="w-4 h-4 text-[#007aff] dark:text-[#0a84ff] shrink-0" />
                <p className="text-xs text-[#6e6e73] dark:text-[#9898a6] truncate">
                  «{dailyQuote.quote}»
                </p>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#9898a6] shrink-0">
                {dailyQuote.tag}
              </span>
            </div>
          )}

          {/* 4 Clean macOS KPI Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.05] dark:border-white/[0.06]">
              <div className="tabular-nums text-xl sm:text-2xl font-bold text-[#007aff] dark:text-[#409cff]">
                {overallStats.newCount}
              </div>
              <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#9898a6] mt-0.5">
                Yangi (O‘rganish)
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.05] dark:border-white/[0.06]">
              <div className="tabular-nums text-xl sm:text-2xl font-bold text-[#c96a00] dark:text-[#ff9f0a]">
                {overallStats.dueReview}
              </div>
              <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#9898a6] mt-0.5">
                Test navbatida
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.05] dark:border-white/[0.06]">
              <div className="tabular-nums text-xl sm:text-2xl font-bold text-[#248a3d] dark:text-[#30d158]">
                {overallStats.longTerm}
              </div>
              <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#9898a6] mt-0.5">
                Uzoq muddat (14+ kun)
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.05] dark:border-white/[0.06]">
              <div className="tabular-nums text-xl sm:text-2xl font-bold">
                {overallStats.total}
                <span className="text-xs font-semibold text-[#248a3d] dark:text-[#30d158] ml-1">
                  ({overallStats.longTermPct}%)
                </span>
              </div>
              <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#9898a6] mt-0.5">
                Jami so‘zlar
              </div>
            </div>
          </div>

          {/* Optional Daily Goal or Quiet Counter */}
          {settings.dailyGoalEnabled ? (
            <div className="flex items-center gap-3 pt-1">
              <Target className="w-4 h-4 text-[#248a3d] dark:text-[#30d158] shrink-0" />
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-[#6e6e73] dark:text-[#9898a6]">
                    Bugungi maqsad
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums font-semibold text-[#248a3d] dark:text-[#30d158]">
                      {todayReviews} / {dailyGoal} ({dailyPct}%)
                    </span>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="text-[11px] text-[#007aff] dark:text-[#409cff] hover:underline"
                    >
                      Tahrirlash
                    </button>
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#30d158] transition-all duration-300"
                    style={{ width: `${dailyPct}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#9898a6] pt-0.5">
              <span className="tabular-nums">
                Bugungi mashqlar: <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">{todayReviews}</strong> ta
              </span>
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-[#007aff] dark:text-[#409cff] hover:underline font-medium"
              >
                Maqsad qo‘yish (ixtiyoriy)
              </button>
            </div>
          )}
        </section>

        {/* Multi-Deck Launcher Bar (when 1+ decks checked) */}
        {selectedDecks.length > 0 && (
          <section className="animate-pop-in mac-card rounded-2xl bg-white dark:bg-[#1e2330] border border-[#007aff]/35 dark:border-[#0a84ff]/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-[#007aff] dark:bg-[#0a84ff] text-white text-xs tabular-nums">
                    {selectedDecks.length} ta bo‘lim
                  </span>
                  <span className="tabular-nums">
                    Jami {selectedDeckStats.total} ta so‘z tanlandi
                  </span>
                </div>
                <p className="text-xs text-[#6e6e73] dark:text-[#9898a6] mt-0.5 tabular-nums">
                  Yangi: {selectedDeckStats.newCount} • Testga tayyor: {selectedDeckStats.due}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDecks([])}
                className="text-xs font-semibold text-[#6e6e73] dark:text-[#9898a6] hover:text-[#ff453a]"
              >
                Tozalash
              </button>
            </div>

            {/* Flexible session word limit */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[#6e6e73] dark:text-[#9898a6] font-medium mr-1">
                Soni:
              </span>
              {[
                { label: 'Hammasi', val: 0 },
                { label: '50', val: 50 },
                { label: '100', val: 100 },
                { label: '150', val: 150 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => {
                    setSessionLimit(opt.val);
                    setCustomLimitText(opt.val > 0 ? String(opt.val) : '');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors ${
                    sessionLimit === opt.val
                      ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white border-transparent'
                      : 'bg-[#f2f2f7] dark:bg-[#12141a] border-black/[0.06] dark:border-white/[0.08]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={2000}
                placeholder="Boshqa"
                value={customLimitText}
                onChange={(e) => {
                  setCustomLimitText(e.target.value);
                  const n = Number(e.target.value);
                  setSessionLimit(Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
                }}
                className="w-20 px-2.5 py-1 rounded-lg bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.08] dark:border-white/[0.1] text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#007aff]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => startSession(selectedDecks, 'learn')}
                className="py-2.5 px-4 rounded-xl bg-[#f2f2f7] dark:bg-[#2a3040] hover:bg-black/10 dark:hover:bg-white/15 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all"
              >
                <BookOpenCheck className="w-4 h-4 text-[#007aff] dark:text-[#409cff]" />
                O‘rganishni boshlash
              </button>
              <button
                type="button"
                onClick={() => startSession(selectedDecks, 'test', true)}
                className="py-2.5 px-4 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm transition-all"
              >
                <GraduationCap className="w-4 h-4" />
                Testni boshlash
              </button>
            </div>
          </section>
        )}

        {/* Decks Section */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-sm sm:text-base font-bold tracking-tight flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#007aff] dark:text-[#0a84ff]" />
                Bo‘limlar (Decks)
              </h2>
              <p className="text-[11px] text-[#6e6e73] dark:text-[#9898a6]">
                Bir nechta bo‘limni belgilab birdaniga o‘rganing yoki test qiling
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {overallStats.newCount > 0 && (
                <button
                  type="button"
                  onClick={() => startSession(['__ALL__'], 'learn')}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#181b22] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#007aff]/40 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <BookOpenCheck className="w-3.5 h-3.5 text-[#007aff] dark:text-[#409cff]" />
                  Yangi ({overallStats.newCount})
                </button>
              )}
              {overallStats.due > 0 && (
                <button
                  type="button"
                  onClick={() => startSession(['__ALL__'], 'test')}
                  className="px-3 py-1.5 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Navbatdagi test ({overallStats.due})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {deckSummaries.map((deck, idx) => {
              const Icon = DECK_ICONS[idx % DECK_ICONS.length];
              const pct = deck.total > 0 ? Math.round((deck.longTerm / deck.total) * 100) : 0;
              const isSelected = selectedDecks.includes(deck.name);

              return (
                <div
                  key={deck.name}
                  className={`mac-card rounded-2xl bg-white dark:bg-[#181b22] border p-4 transition-all space-y-3 ${
                    isSelected
                      ? 'border-[#007aff] dark:border-[#0a84ff] ring-2 ring-[#007aff]/15'
                      : 'border-black/[0.07] dark:border-white/[0.08] hover:border-black/15 dark:hover:border-white/15'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      onClick={() => toggleDeckSelection(deck.name)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                    >
                      <button
                        type="button"
                        aria-label={`${deck.name} ni tanlash`}
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#007aff] dark:bg-[#0a84ff] border-transparent text-white'
                            : 'border-black/20 dark:border-white/20 bg-transparent'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>

                      <div className="w-9 h-9 rounded-xl bg-[#007aff]/10 dark:bg-[#0a84ff]/14 text-[#007aff] dark:text-[#409cff] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>

                      <div className="min-w-0">
                        <h3 className="font-bold text-sm truncate">{deck.name}</h3>
                        <p className="text-[11px] text-[#6e6e73] dark:text-[#9898a6] tabular-nums">
                          {deck.total} ta so‘z • {pct}% uzoq muddatda
                        </p>
                      </div>
                    </div>

                    {deck.due > 0 ? (
                      <span className="tabular-nums px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#ff9f0a]/14 text-[#b25000] dark:text-[#ff9f0a] shrink-0">
                        {deck.due} navbatda
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#30d158]/14 text-[#248a3d] dark:text-[#30d158] shrink-0">
                        Tayyor
                      </span>
                    )}
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-[#30d158] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {/* Separated Learn vs Test Actions per Deck */}
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => startSession([deck.name], 'learn')}
                      className="py-2 px-3 rounded-xl bg-[#f2f2f7] dark:bg-[#222630] hover:bg-black/8 dark:hover:bg-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <BookOpenCheck className="w-3.5 h-3.5 text-[#007aff] dark:text-[#409cff]" />
                      O‘rganish
                      {deck.newCount > 0 && (
                        <span className="tabular-nums text-[10px] px-1.5 rounded-full bg-[#007aff]/12 text-[#007aff] dark:text-[#409cff]">
                          {deck.newCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => startSession([deck.name], 'test', deck.due === 0)}
                      className="py-2 px-3 rounded-xl bg-[#007aff]/10 dark:bg-[#0a84ff]/15 hover:bg-[#007aff]/18 dark:hover:bg-[#0a84ff]/25 text-[#007aff] dark:text-[#409cff] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      Test qilish
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: ACTIVE SESSION (SEPARATED O'RGANISH vs 2-TOMONLAMA TEST)
  // =========================================================================
  const deckTitleLabel = activeDecks.includes('__ALL__')
    ? 'Barcha bo‘limlar'
    : activeDecks.length === 1
    ? activeDecks[0]
    : `${activeDecks.length} ta bo‘lim`;

  const currentExamples: ExampleSentence[] = currentCard ? getCardExamples(currentCard) : [];

  const sm2Previews = currentCard
    ? RATING_CONFIG.map((cfg) => ({
        ...cfg,
        preview: calculateSm2(currentCard, cfg.rating),
      }))
    : [];

  const isKanjiWriteMode = phase === 'test' && currentTestItem?.dir === 'meaning_to_kanji';

  return (
    <div className="space-y-3.5 animate-pop-in">
      {/* Top Bar: Back + Phase Switcher + Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setActiveDecks(null)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#181b22] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#007aff]/40 text-xs font-semibold transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Bo‘limlar</span>
          <span className="text-[#007aff] dark:text-[#409cff]">• {deckTitleLabel}</span>
        </button>

        {/* Separated Learn vs Test Phase Switcher */}
        <div className="inline-flex p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => switchPhaseInsideSession('learn')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              phase === 'learn'
                ? 'bg-white dark:bg-[#2a2e39] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm'
                : 'text-[#6e6e73] dark:text-[#9898a6]'
            }`}
          >
            <BookOpenCheck className="w-3.5 h-3.5 text-[#007aff] dark:text-[#409cff]" />
            O‘rganish
          </button>
          <button
            type="button"
            onClick={() => switchPhaseInsideSession('test')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              phase === 'test'
                ? 'bg-white dark:bg-[#2a2e39] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm'
                : 'text-[#6e6e73] dark:text-[#9898a6]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 text-[#30d158]" />
            Test
          </button>
        </div>

        {/* Speed + Auto-ovoz + Kana Controls */}
        <div className="flex items-center gap-1.5 ml-auto flex-wrap">
          {!isKanjiWriteMode && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ showReading: !settings.showReading })}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                settings.showReading
                  ? 'bg-[#5e5ce6]/12 border-[#5e5ce6]/30 text-[#5856d6] dark:text-[#8e8cff]'
                  : 'bg-white dark:bg-[#181b22] border-black/[0.08] dark:border-white/[0.1] text-[#6e6e73] dark:text-[#9898a6]'
              }`}
            >
              {settings.showReading ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>かな</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ttsSpeed: settings.ttsSpeed === 1 ? 0.85 : 1 })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-[#181b22] border border-black/[0.08] dark:border-white/[0.1] text-[#6e6e73] dark:text-[#d1d1d6]"
            title="Talaffuz tezligi"
          >
            <Gauge className="w-3.5 h-3.5" />
            <span className="tabular-nums">{settings.ttsSpeed === 0.85 ? '0.85x' : '1.0x'}</span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ autoPlay: !settings.autoPlay })}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
              settings.autoPlay
                ? 'bg-[#30d158]/12 border-[#30d158]/30 text-[#248a3d] dark:text-[#30d158]'
                : 'bg-white dark:bg-[#181b22] border-black/[0.08] dark:border-white/[0.1] text-[#6e6e73] dark:text-[#9898a6]'
            }`}
            title="Karta o‘girilganda avtomatik talaffuz"
          >
            {settings.autoPlay ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>Avto-ovoz</span>
          </button>
        </div>
      </div>

      {/* Mode Sub-Bar: Learn Filter OR 2-Way Test Direction Switcher */}
      {phase === 'learn' ? (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="inline-flex p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.05] text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setLearnFilter('new_first');
                buildLearnQueue(activeDecks, 'new_first', sessionLimit);
              }}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                learnFilter === 'new_first'
                  ? 'bg-white dark:bg-[#242832] shadow-sm text-[#1d1d1f] dark:text-white'
                  : 'text-[#6e6e73] dark:text-[#9898a6]'
              }`}
            >
              Yangi so‘zlar
            </button>
            <button
              type="button"
              onClick={() => {
                setLearnFilter('all');
                buildLearnQueue(activeDecks, 'all', sessionLimit);
              }}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                learnFilter === 'all'
                  ? 'bg-white dark:bg-[#242832] shadow-sm text-[#1d1d1f] dark:text-white'
                  : 'text-[#6e6e73] dark:text-[#9898a6]'
              }`}
            >
              Hammasi
            </button>
          </div>
          <span className="text-[11px] text-[#6e6e73] dark:text-[#9898a6]">
            Kartani o‘girib o‘rganing — {'<'}1 daq takrori sizni chalg‘itmaydi
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#181b22] border border-black/[0.07] dark:border-white/[0.08] w-full sm:w-auto">
            {(
              [
                { id: 'both', label: '2 tomonlama' },
                { id: 'kanji_to_meaning', label: 'Kanji → かな → Ma’no' },
                { id: 'meaning_to_kanji', label: 'かな + Ma’no → Kanji' },
              ] as { id: TestDirection; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleChangeTestDirection(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1 flex-1 sm:flex-initial ${
                  testDirection === opt.id
                    ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                    : 'text-[#6e6e73] dark:text-[#9898a6] hover:text-[#1d1d1f] dark:hover:text-white'
                }`}
              >
                {opt.id === 'both' && <ArrowLeftRight className="w-3 h-3" />}
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.05] text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => buildTestQueue(activeDecks, testDirection, false, sessionLimit)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                !freeTestMode
                  ? 'bg-white dark:bg-[#242832] shadow-sm text-[#1d1d1f] dark:text-white'
                  : 'text-[#6e6e73] dark:text-[#9898a6]'
              }`}
            >
              Navbatdagilar
            </button>
            <button
              type="button"
              onClick={() => buildTestQueue(activeDecks, testDirection, true, sessionLimit)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                freeTestMode
                  ? 'bg-white dark:bg-[#242832] shadow-sm text-[#1d1d1f] dark:text-white'
                  : 'text-[#6e6e73] dark:text-[#9898a6]'
              }`}
            >
              Hammasi
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE CARD VIEW */}
      {currentCard ? (
        <div className="space-y-3.5">
          {/* Progress */}
          <div className="space-y-1.5 px-1">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#9898a6]">
              <span className="tabular-nums">
                {phase === 'learn' ? 'O‘rganish' : 'Test'}:{' '}
                <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {phase === 'learn' ? learnDone : testDone} /{' '}
                  {phase === 'learn' ? learnTotal : testTotal}
                </strong>{' '}
                (
                {phase === 'learn' ? activeLearnQueue.length : activeTestQueue.length} ta qoldi)
              </span>
              <span className="hidden sm:inline">
                Space — o‘girish • A — ovoz{' '}
                {phase === 'learn' ? '• ← / → — yurish' : '• 1–4 — baho'}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#007aff] dark:bg-[#0a84ff] transition-all duration-300"
                style={{
                  width: `${(() => {
                    const done = phase === 'learn' ? learnDone : testDone;
                    const tot = phase === 'learn' ? learnTotal : testTotal;
                    return tot > 0 ? Math.min(100, Math.round((done / tot) * 100)) : 0;
                  })()}%`,
                }}
              />
            </div>
          </div>

          {/* 3D Flip Card — Text is FULLY selectable/copyable */}
          <div
            className={`perspective-1200 ${
              swipeAnim === 'left'
                ? 'animate-swipe-left'
                : swipeAnim === 'right'
                ? 'animate-swipe-right'
                : ''
            }`}
            style={{
              transform: dragOffsetX
                ? `translateX(${dragOffsetX}px) rotate(${dragOffsetX * 0.02}deg)`
                : undefined,
              transition: dragOffsetX ? 'none' : 'transform 0.2s ease',
            }}
            onTouchStart={(e) => {
              touchStartRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }}
            onTouchMove={(e) => {
              if (!touchStartRef.current || !isFlipped) return;
              const dx = e.touches[0].clientX - touchStartRef.current.x;
              const dy = e.touches[0].clientY - touchStartRef.current.y;
              if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 16) {
                setDragOffsetX(Math.max(-100, Math.min(100, dx)));
              }
            }}
            onTouchEnd={() => {
              if (isFlipped && Math.abs(dragOffsetX) > 75) {
                if (phase === 'learn') {
                  handleLearnNext(dragOffsetX < 0);
                } else {
                  handleRateTest(dragOffsetX < 0 ? 1 : 3);
                }
              } else {
                setDragOffsetX(0);
              }
              touchStartRef.current = null;
            }}
          >
            <div
              onClick={() => {
                // Allow user to select and copy text without accidentally flipping
                const selection = window.getSelection()?.toString();
                if (selection && selection.length > 0) return;
                if (Math.abs(dragOffsetX) < 10) {
                  flipCard();
                }
              }}
              className={`grid grid-cols-1 w-full preserve-3d transition-transform duration-500 cursor-pointer ${
                isFlipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* ================= FRONT FACE ================= */}
              <div className="[grid-area:1/1] backface-hidden mac-card min-h-[340px] sm:min-h-[380px] rounded-2xl bg-white dark:bg-[#181b22] border border-black/[0.08] dark:border-white/[0.09] p-5 sm:p-7 flex flex-col justify-between select-text">
                {/* Top Card Header */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#9898a6]">
                      {currentCard.deck || 'Umumiy'}
                    </span>
                    {phase === 'test' && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#007aff]/10 dark:bg-[#0a84ff]/15 text-[#007aff] dark:text-[#409cff]">
                        {isKanjiWriteMode
                          ? 'かな + Ma’no → Kanji yozish'
                          : 'Kanji → かな → Ma’no'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {!isKanjiWriteMode && (
                      <CopyButton text={currentCard.kanji} title="Kanjini nusxalash" />
                    )}
                    {isKanjiWriteMode && currentCard.reading && (
                      <CopyButton text={currentCard.reading} title="Kanani nusxalash" />
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void playCurrentAudio(currentCard);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95 ${
                        isSpeaking
                          ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                          : 'bg-[#007aff]/10 dark:bg-[#0a84ff]/14 hover:bg-[#007aff]/18 text-[#007aff] dark:text-[#409cff]'
                      }`}
                    >
                      <Volume2 className={`w-3.5 h-3.5 ${isSpeaking ? 'animate-pulse' : ''}`} />
                      Eshitish
                    </button>
                  </div>
                </div>

                {/* Front Center Content */}
                {isKanjiWriteMode ? (
                  /* DIRECTION 2 FRONT: Kana + Uzbek Meaning -> Write Kanji */
                  <div
                    className="my-auto py-4 space-y-4 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="space-y-1">
                      {currentCard.reading && (
                        <div className="font-jp text-2xl sm:text-3xl font-bold text-[#5856d6] dark:text-[#8e8cff]">
                          {currentCard.reading}
                        </div>
                      )}
                      <div className="text-xl sm:text-2xl font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {currentCard.meaning}
                      </div>
                    </div>

                    {/* Typing Input + Check */}
                    <div className="w-full max-w-sm mx-auto space-y-2">
                      <div className="flex items-stretch gap-2 w-full">
                        <input
                          type="text"
                          value={typedKanji}
                          onChange={(e) => setTypedKanji(e.target.value)}
                          placeholder="Kanjini yozing..."
                          className="min-w-0 flex-1 w-full px-3 py-2.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.1] dark:border-white/[0.12] font-jp text-base sm:text-lg font-bold text-center focus:outline-none focus:ring-2 focus:ring-[#007aff]"
                        />
                        <button
                          type="button"
                          onClick={handleCheckWrittenKanji}
                          className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white text-xs font-semibold shrink-0"
                        >
                          Tekshirish
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowSketchPad((s) => !s)}
                        className="text-xs font-semibold text-[#007aff] dark:text-[#409cff] hover:underline inline-flex items-center gap-1"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        {showSketchPad
                          ? 'Chizish taxtasini yopish'
                          : 'Qo‘lda yozib mashq qilish (ekran)'}
                      </button>
                    </div>

                    {showSketchPad && (
                      <div className="max-w-sm mx-auto">
                        <KanjiSketchPad
                          onSnapshotChange={setSketchSnapshot}
                          resetTrigger={currentCard.id}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  /* DIRECTION 1 & LEARN FRONT: Kanji -> Kana -> Meaning */
                  <div className="my-auto text-center py-6 space-y-3">
                    <div className="font-jp font-black text-5xl sm:text-7xl tracking-tight leading-tight break-words">
                      {currentCard.kanji}
                    </div>

                    {(settings.showReading || peekKana) && currentCard.reading && (
                      <div className="font-jp text-xl sm:text-2xl font-semibold text-[#5856d6] dark:text-[#8e8cff]">
                        {currentCard.reading}
                      </div>
                    )}

                    {/* Step 1 reveal button in Kanji -> Kana -> Meaning Test mode */}
                    {phase === 'test' && !settings.showReading && !peekKana && currentCard.reading && (
                      <div onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setPeekKana(true);
                            if (settings.autoPlay) void playCurrentAudio(currentCard);
                          }}
                          className="px-3 py-1 rounded-full text-xs font-semibold bg-[#5e5ce6]/12 text-[#5856d6] dark:text-[#8e8cff] hover:bg-[#5e5ce6]/20 transition-colors"
                        >
                          1. かな o‘qilishini ko‘rish
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="text-center text-xs text-[#8e8e93]">
                  {isKanjiWriteMode
                    ? 'Yozib bo‘lgach «Tekshirish» yoki «Javobni ko‘rish» ni bosing'
                    : 'Javob va tabiiy gapni ko‘rish uchun kartani bosing'}
                </div>
              </div>

              {/* ================= BACK FACE ================= */}
              <div className="[grid-area:1/1] backface-hidden rotate-y-180 mac-card min-h-[340px] sm:min-h-[380px] rounded-2xl bg-white dark:bg-[#181b22] border border-[#007aff]/35 dark:border-[#0a84ff]/35 p-5 sm:p-6 flex flex-col select-text">
                {/* Written Answer Verification Banner (for Direction 2) */}
                {isKanjiWriteMode && (writeChecked || sketchSnapshot) && (
                  <div
                    className={`mb-3 p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      writeChecked === 'exact'
                        ? 'bg-[#30d158]/12 border-[#30d158]/30 text-[#248a3d] dark:text-[#30d158]'
                        : writeChecked === 'wrong'
                        ? 'bg-[#ff453a]/10 border-[#ff453a]/25 text-[#d70015] dark:text-[#ff6961]'
                        : 'bg-[#f2f2f7] dark:bg-[#12141a] border-black/[0.07] dark:border-white/[0.08]'
                    }`}
                  >
                    <div className="text-xs font-semibold space-y-0.5">
                      {writeChecked === 'exact' && (
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          To‘g‘ri yozdingiz! ({typedKanji})
                        </div>
                      )}
                      {writeChecked === 'wrong' && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Siz yozdingiz: <strong className="font-jp">{typedKanji}</strong> •
                            To‘g‘risi: <strong className="font-jp">{currentCard.kanji}</strong>
                          </span>
                        </div>
                      )}
                      {!writeChecked && sketchSnapshot && (
                        <span>Qo‘lda yozganingizni yuqoridagi kanji bilan solishtiring</span>
                      )}
                    </div>

                    {sketchSnapshot && (
                      <img
                        src={sketchSnapshot}
                        alt="Chizilgan kanji"
                        className="h-12 w-14 object-contain rounded-lg bg-white dark:bg-[#181b22] border border-black/10 dark:border-white/15 shrink-0"
                      />
                    )}
                  </div>
                )}

                {/* Back Top Word + Reading + Meaning + Copy/Speak */}
                <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-black/[0.07] dark:border-white/[0.08]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-jp font-black text-2xl sm:text-3xl">
                        {currentCard.kanji}
                      </span>
                      {currentCard.reading && (
                        <span className="font-jp text-base sm:text-lg font-semibold text-[#5856d6] dark:text-[#8e8cff]">
                          {currentCard.reading}
                        </span>
                      )}
                      <div onClick={(e) => e.stopPropagation()} className="inline-flex gap-1">
                        <CopyButton text={currentCard.kanji} title="Kanjini nusxalash" iconOnly />
                        <CopyButton
                          text={`${currentCard.kanji}${
                            currentCard.reading ? ` (${currentCard.reading})` : ''
                          } — ${currentCard.meaning}`}
                          label="Nusxa"
                          title="Karta matnini nusxalash"
                        />
                      </div>
                    </div>
                    <div className="text-lg sm:text-xl font-bold text-[#248a3d] dark:text-[#30d158] mt-1">
                      {currentCard.meaning}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void playCurrentAudio(currentCard);
                    }}
                    className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center active:scale-95 transition-colors ${
                      isSpeaking
                        ? 'bg-[#007aff] dark:bg-[#0a84ff] text-white'
                        : 'bg-[#007aff]/12 dark:bg-[#0a84ff]/16 text-[#007aff] dark:text-[#409cff]'
                    }`}
                    aria-label="Talaffuzni eshitish"
                  >
                    <Volume2 className={`w-5 h-5 ${isSpeaking ? 'animate-pulse' : ''}`} />
                  </button>
                </div>

                {/* Back Body Details */}
                <div className="space-y-3 pt-3.5 text-sm flex-1">
                  {currentCard.mnemonic && (
                    <div className="p-3.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.05] dark:border-white/[0.07]">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-[#007aff] dark:text-[#409cff]">
                          Kanji hikoyasi (Mnemonika)
                        </span>
                        <CopyButton text={currentCard.mnemonic} iconOnly />
                      </div>
                      <p className="leading-relaxed text-[#1d1d1f] dark:text-[#e5e5ea]">
                        {currentCard.mnemonic}
                      </p>
                    </div>
                  )}

                  {currentCard.note && (
                    <div className="p-3.5 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.05] dark:border-white/[0.07]">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5856d6] dark:text-[#8e8cff] mb-1">
                        <Lightbulb className="w-3.5 h-3.5" />
                        Farqi / Izoh
                      </div>
                      <p className="leading-relaxed text-[#1d1d1f] dark:text-[#e5e5ea]">
                        {currentCard.note}
                      </p>
                    </div>
                  )}

                  {/* Natural Example Sentence (Replaces Jukugo!) */}
                  {currentExamples.length > 0 && (
                    <div className="space-y-2">
                      {currentExamples.map((ex, idx) => (
                        <div
                          key={idx}
                          onClick={(e) => e.stopPropagation()}
                          className="p-3.5 rounded-xl bg-[#007aff]/[0.06] dark:bg-[#0a84ff]/[0.08] border border-[#007aff]/18 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#007aff] dark:text-[#409cff]">
                              <MessageSquareText className="w-3.5 h-3.5" />
                              Tabiiy gap (Misol)
                            </span>
                            <div className="flex items-center gap-1">
                              <CopyButton
                                text={`${ex.ja}\n${ex.reading}\n${ex.uz}`}
                                title="Gapni nusxalash"
                                iconOnly
                              />
                              <button
                                type="button"
                                onClick={() => void onSpeak(ex.ja)}
                                className="w-7 h-7 rounded-lg bg-white/80 dark:bg-white/[0.08] text-[#007aff] dark:text-[#409cff] flex items-center justify-center hover:scale-105 transition-transform"
                                title="Gapni eshitish"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <p className="font-jp font-semibold text-base leading-relaxed">
                            {highlightWordInSentence(ex.ja, currentCard.kanji)}
                          </p>
                          {ex.reading && (
                            <p className="font-jp text-xs text-[#6e6e73] dark:text-[#9898a6] leading-relaxed">
                              {ex.reading}
                            </p>
                          )}
                          {ex.uz && (
                            <p className="text-xs sm:text-sm font-medium text-[#248a3d] dark:text-[#30d158] pt-0.5">
                              {ex.uz}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ================= BOTTOM CONTROLS ================= */}
          {!isFlipped ? (
            <button
              type="button"
              onClick={() => (isKanjiWriteMode ? handleCheckWrittenKanji() : flipCard(true))}
              className="w-full py-3.5 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white font-semibold text-sm sm:text-base shadow-sm active:scale-[0.99] transition-all"
            >
              {isKanjiWriteMode ? 'Tekshirish va Javobni ko‘rish' : 'Javobni ko‘rish'}
            </button>
          ) : phase === 'learn' ? (
            /* LEARN CONTROLS: No confusing 4 SM-2 buttons, no <1m trap! */
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleLearnPrev}
                disabled={learnHistory.length === 0}
                className="py-3 px-3 rounded-xl bg-white dark:bg-[#181b22] border border-black/[0.08] dark:border-white/[0.1] disabled:opacity-40 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Oldingi
              </button>

              <button
                type="button"
                onClick={() => handleLearnNext(true)}
                className="py-3 px-3 rounded-xl bg-[#ff9f0a]/12 hover:bg-[#ff9f0a]/20 border border-[#ff9f0a]/30 text-[#b25000] dark:text-[#ffb340] font-semibold text-xs sm:text-sm"
              >
                Keyinroq (Oxiriga)
              </button>

              <button
                type="button"
                onClick={() => handleLearnNext(false)}
                className="py-3 px-3 rounded-xl bg-[#248a3d] hover:bg-[#1e7432] dark:bg-[#30d158] dark:text-[#0c0e13] text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Check className="w-4 h-4" />
                O‘rgandim
              </button>
            </div>
          ) : (
            /* TEST CONTROLS: Long-Term Memory SM-2 (never traps inside 4 words!) */
            <div className="grid grid-cols-4 gap-2">
              {sm2Previews.map(({ rating, label, keyHint, colorClass, preview }) => {
                const isSuggested =
                  (writeChecked === 'wrong' && rating === 1) ||
                  (writeChecked === 'exact' && rating === 3);

                return (
                  <button
                    key={rating}
                    type="button"
                    onClick={() => handleRateTest(rating)}
                    className={`flex flex-col items-center justify-center py-2.5 px-1.5 rounded-xl border font-semibold transition-all active:scale-95 ${colorClass} ${
                      isSuggested ? 'ring-2 ring-current ring-offset-1 dark:ring-offset-[#0c0e13]' : ''
                    }`}
                  >
                    <span className="tabular-nums text-[10px] opacity-80 mb-0.5">
                      {rating === 1 ? 'Ertaga / oxiri' : preview.label}
                    </span>
                    <span className="text-xs sm:text-sm font-bold leading-tight">{label}</span>
                    <span className="hidden sm:inline text-[10px] opacity-55 mt-0.5">
                      [{keyHint}]
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ================= SESSION COMPLETE VIEW ================= */
        <div className="mac-card relative overflow-hidden animate-pop-in rounded-2xl bg-white dark:bg-[#181b22] border border-black/[0.08] dark:border-white/[0.09] p-7 sm:p-10 text-center">
          {showConfetti && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-around overflow-hidden h-40">
              {['✨', '🌙', '⚔️', '⭐', '✓'].map((emoji, i) => (
                <span
                  key={i}
                  style={{ animationDelay: `${i * 0.12}s` }}
                  className="animate-confetti text-2xl opacity-80"
                >
                  {emoji}
                </span>
              ))}
            </div>
          )}

          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#30d158]/15 text-[#248a3d] dark:text-[#30d158] flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <h3 className="text-xl sm:text-2xl font-bold mb-1.5">
            {phase === 'learn' ? 'O‘rganish bosqichi tugadi!' : 'Test bosqichi yakunlandi!'}
          </h3>

          <p className="text-sm text-[#6e6e73] dark:text-[#9898a6] max-w-md mx-auto mb-5">
            {phase === 'learn'
              ? `${learnDone} ta so‘z ko‘rib chiqildi. Endi ularni ikki tomonlama test orqali mustahkamlashingiz mumkin.`
              : settings.humorEnabled
              ? getSessionCompleteMessage()
              : `${testTotal} ta testdan ${Math.max(0, testTotal - missedItems.length)} tasi muvaffaqiyatli yechildi.`}
          </p>

          {phase === 'test' && testTotal > 0 && (
            <div className="inline-flex items-center gap-4 px-4 py-2 rounded-xl bg-[#f2f2f7] dark:bg-[#12141a] border border-black/[0.06] dark:border-white/[0.08] text-xs font-semibold mb-6 tabular-nums">
              <span className="text-[#248a3d] dark:text-[#30d158]">
                To‘g‘ri: {Math.max(0, testDone - missedItems.length)}
              </span>
              <span className="text-[#d70015] dark:text-[#ff6961]">
                Xato: {missedItems.length}
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 flex-wrap">
            {phase === 'learn' ? (
              <button
                type="button"
                onClick={() => switchPhaseInsideSession('test')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white font-semibold text-sm shadow-sm"
              >
                <GraduationCap className="w-4 h-4" />
                Endi Test qilish (2 tomonlama)
              </button>
            ) : (
              <>
                {missedItems.length > 0 && (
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
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#ff453a] hover:bg-[#e03228] text-white font-semibold text-sm shadow-sm"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Xato qilingan {missedItems.length} tasini qayta test qilish
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => buildTestQueue(activeDecks, testDirection, true, sessionLimit)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#007aff] hover:bg-[#006be0] dark:bg-[#0a84ff] text-white font-semibold text-sm shadow-sm"
                >
                  <Sparkles className="w-4 h-4" />
                  Barchasini qayta test qilish
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setActiveDecks(null)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] font-semibold text-sm"
            >
              ← Bo‘limlarga qaytish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
