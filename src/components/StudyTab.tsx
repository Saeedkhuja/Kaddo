import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpenText,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Gauge,
  Languages,
  Layers,
  Lightbulb,
  Link2,
  Loader2,
  Moon,
  Newspaper,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { generateMiniStoryWithGemini } from '../lib/gemini';
import { getBatmanQuote, getRatingQuip, getSessionCompleteQuip } from '../lib/humor';
import { calculateSm2, isCardDue } from '../lib/sm2';
import { createUuid, loadStoriesSync, saveStoriesLocal } from '../lib/storage';
import { Card, MiniStory, ReviewRating, StoryStyle, UserSettings } from '../types';
import { BatEmblem } from './BatIcon';
import { EmptyState } from './EmptyState';
import { JapanExploreHub } from './JapanExploreHub';

interface StudyTabProps {
  cards: Card[];
  settings: UserSettings;
  todayReviews: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
  onAddCard: (card: Card) => void;
  onSpeak: (text: string) => Promise<void>;
  onGoAdd: () => void;
  onOpenSettings: () => void;
  onModelResolved: (model: string) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'humor', message: string) => void;
  hasGoogleUser: boolean;
  onGoogleSignIn: () => void;
}

const RATING_CONFIG: {
  rating: ReviewRating;
  label: string;
  keyHint: string;
  colorClass: string;
}[] = [
  {
    rating: 1,
    label: 'Qayta',
    keyHint: '1',
    colorClass:
      'bg-[#c5584e]/10 hover:bg-[#c5584e]/18 text-[#b5483e] dark:text-[#e58a81] border-[#c5584e]/30',
  },
  {
    rating: 2,
    label: 'Qiyin',
    keyHint: '2',
    colorClass:
      'bg-[#d4a64a]/14 hover:bg-[#d4a64a]/22 text-[#9c6e1b] dark:text-[#e4bb67] border-[#d4a64a]/35',
  },
  {
    rating: 3,
    label: 'Yaxshi',
    keyHint: '3',
    colorClass:
      'bg-[#3b9b6d]/12 hover:bg-[#3b9b6d]/20 text-[#2b7d56] dark:text-[#68c798] border-[#3b9b6d]/30',
  },
  {
    rating: 4,
    label: 'Oson',
    keyHint: '4',
    colorClass:
      'bg-[#5a6ad4]/12 hover:bg-[#5a6ad4]/20 text-[#4655b8] dark:text-[#8d9af0] border-[#5a6ad4]/30',
  },
];

const DECK_ICONS = [Shield, Zap, Moon, Compass, Layers];

function highlightVocabulary(text: string, targetWords: string[]) {
  const cleanTargets = targetWords
    .map((w) => w.trim())
    .filter((w) => w.length > 0)
    .sort((a, b) => b.length - a.length);

  if (cleanTargets.length === 0) return text;

  const escaped = cleanTargets.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'g');
  const parts = text.split(regex);
  const targetSet = new Set(cleanTargets);

  return parts.map((part, idx) =>
    targetSet.has(part) ? (
      <mark
        key={idx}
        className="px-1 py-0.5 mx-0.5 rounded-md bg-[#d4a64a]/22 text-[#8f6314] dark:text-[#f0cb7d] font-bold"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function StudyTab({
  cards,
  settings,
  todayReviews,
  onUpdateSettings,
  onReviewCard,
  onAddCard,
  onSpeak,
  onGoAdd,
  onOpenSettings,
  onModelResolved,
  onNotify,
  hasGoogleUser,
  onGoogleSignIn,
}: StudyTabProps) {
  // null = Home Hub (Stats + Decks + Mini Stories), string = Active Flashcard Session
  const [activeDeckSession, setActiveDeckSession] = useState<string | null>(null);
  const [freePracticeMode, setFreePracticeMode] = useState(false);
  const [sessionQueue, setSessionQueue] = useState<string[]>([]);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionCompleted, setSessionCompleted] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [swipeAnim, setSwipeAnim] = useState<'left' | 'right' | null>(null);
  const [quip, setQuip] = useState<string>('');
  const [showConfetti, setShowConfetti] = useState(false);

  // Mini Story / News Hub state
  const [stories, setStories] = useState<MiniStory[]>(() => loadStoriesSync());
  const [selectedStoryId, setSelectedStoryId] = useState<string | null>(
    () => loadStoriesSync()[0]?.id ?? null
  );
  const [storyStyle, setStoryStyle] = useState<StoryStyle>('story');
  const [storyDeck, setStoryDeck] = useState<string>('Barchasi');
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [showStoryReading, setShowStoryReading] = useState(true);
  const [showStoryUz, setShowStoryUz] = useState(false);
  const [speakingSentenceIdx, setSpeakingSentenceIdx] = useState<number | 'all' | null>(null);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  const overallStats = useMemo(() => {
    const now = Date.now();
    const total = cards.length;
    const due = cards.filter((c) => isCardDue(c, now)).length;
    const learning = cards.filter((c) => c.status === 'learning').length;
    const mastered = cards.filter((c) => c.status === 'mastered').length;
    const masteredPct = total > 0 ? Math.round((mastered / total) * 100) : 0;
    return { total, due, learning, mastered, masteredPct };
  }, [cards]);

  const deckSummaries = useMemo(() => {
    const now = Date.now();
    const map = new Map<
      string,
      { name: string; total: number; due: number; mastered: number; learning: number }
    >();

    for (const c of cards) {
      const deckName = c.deck || 'Umumiy';
      const entry = map.get(deckName) || {
        name: deckName,
        total: 0,
        due: 0,
        mastered: 0,
        learning: 0,
      };
      entry.total += 1;
      if (isCardDue(c, now)) entry.due += 1;
      if (c.status === 'mastered') entry.mastered += 1;
      if (c.status === 'learning') entry.learning += 1;
      map.set(deckName, entry);
    }

    return Array.from(map.values()).sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  }, [cards]);

  const startDeckSession = useCallback(
    (deckName: string, freeMode: boolean) => {
      const now = Date.now();
      const matching =
        deckName === 'Barchasi'
          ? cards
          : cards.filter((c) => (c.deck || 'Umumiy') === deckName);

      const target = freeMode ? matching : matching.filter((c) => isCardDue(c, now));
      const ids = target.map((c) => c.id);

      setActiveDeckSession(deckName);
      setFreePracticeMode(freeMode);
      setSessionQueue(ids);
      setSessionTotal(ids.length);
      setSessionCompleted(0);
      setIsFlipped(false);
      setShowConfetti(false);
      setQuip('');
    },
    [cards]
  );

  const sessionPoolCards = useMemo(() => {
    if (!activeDeckSession) return [];
    if (activeDeckSession === 'Barchasi') return cards;
    return cards.filter((c) => (c.deck || 'Umumiy') === activeDeckSession);
  }, [cards, activeDeckSession]);

  const activeQueue = useMemo(() => {
    const map = new Map(sessionPoolCards.map((c) => [c.id, c]));
    return sessionQueue.filter((id) => map.has(id));
  }, [sessionQueue, sessionPoolCards]);

  const currentCard = useMemo(() => {
    if (activeQueue.length === 0) return null;
    return sessionPoolCards.find((c) => c.id === activeQueue[0]) || null;
  }, [activeQueue, sessionPoolCards]);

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

  useEffect(() => {
    if (activeDeckSession && currentCard && settings.autoPlay) {
      void playCurrentAudio(currentCard);
    }
  }, [activeDeckSession, currentCard?.id, settings.autoPlay, playCurrentAudio]);

  const handleRate = useCallback(
    (rating: ReviewRating) => {
      if (!currentCard || swipeAnim) return;

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(rating === 1 ? [18, 30, 18] : 15);
      }

      if (settings.humorEnabled) {
        setQuip(getRatingQuip(rating));
      }

      setSwipeAnim(rating === 1 ? 'left' : 'right');

      setTimeout(() => {
        onReviewCard(currentCard.id, rating);

        setSessionQueue((prev) => {
          const rest = prev.slice(1);
          if (rating === 1) {
            const insertAt = Math.min(2, rest.length);
            const next = [...rest];
            next.splice(insertAt, 0, currentCard.id);
            return next;
          }
          setSessionCompleted((c) => c + 1);
          if (rest.length === 0) {
            setShowConfetti(true);
          }
          return rest;
        });

        setIsFlipped(false);
        setSwipeAnim(null);
        setDragOffsetX(0);
      }, 190);
    },
    [currentCard, swipeAnim, settings.humorEnabled, onReviewCard]
  );

  useEffect(() => {
    if (!activeDeckSession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (!currentCard) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        void playCurrentAudio(currentCard);
      } else if (isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key) as ReviewRating);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDeckSession, currentCard, isFlipped, handleRate, playCurrentAudio]);

  const handleGenerateMiniStory = async () => {
    if (!settings.geminiApiKey.trim()) {
      onNotify('error', 'Avval ⚙️ Sozlamalar da Gemini API kalitini kiriting.');
      onOpenSettings();
      return;
    }

    const pool =
      storyDeck === 'Barchasi'
        ? cards
        : cards.filter((c) => (c.deck || 'Umumiy') === storyDeck);

    if (pool.length === 0) {
      onNotify('error', 'Tanlangan bo‘limda so‘zlar yo‘q.');
      return;
    }

    // Prioritize due / learning / new words, shuffled lightly for variety
    const sorted = [...pool].sort((a, b) => {
      const aDue = isCardDue(a) ? 0 : 1;
      const bDue = isCardDue(b) ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      return Math.random() - 0.5;
    });

    const chosen = sorted.slice(0, 10).map((c) => ({
      kanji: c.kanji,
      meaning: c.meaning,
    }));

    setIsGeneratingStory(true);
    try {
      const res = await generateMiniStoryWithGemini(
        chosen,
        storyStyle,
        settings.geminiApiKey,
        settings.geminiModel,
        (resolved) => {
          onModelResolved(resolved);
          onNotify('info', `Faol model avtomatik tanlandi: ${resolved}`);
        }
      );

      const newStory: MiniStory = {
        id: createUuid(),
        style: storyStyle,
        deck: storyDeck,
        titleJa: res.titleJa,
        titleUz: res.titleUz,
        sentences: res.sentences,
        usedWords: res.usedWords.length > 0 ? res.usedWords : chosen.map((w) => w.kanji),
        createdAt: new Date().toISOString(),
      };

      const nextStories = [newStory, ...stories].slice(0, 10);
      setStories(nextStories);
      saveStoriesLocal(nextStories);
      setSelectedStoryId(newStory.id);
      onNotify('success', '5–6 gapli mini matn tayyor bo‘ldi! 🦇📖');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Matn yaratib bo‘lmadi.');
    } finally {
      setIsGeneratingStory(false);
    }
  };

  const activeStory = useMemo(() => {
    if (stories.length === 0) return null;
    return stories.find((s) => s.id === selectedStoryId) || stories[0];
  }, [stories, selectedStoryId]);

  const handleSpeakStory = async (story: MiniStory) => {
    setSpeakingSentenceIdx('all');
    try {
      const fullJa = story.sentences.map((s) => s.ja).join(' ');
      await onSpeak(fullJa);
    } finally {
      setSpeakingSentenceIdx(null);
    }
  };

  const handleSpeakSentence = async (text: string, idx: number) => {
    setSpeakingSentenceIdx(idx);
    try {
      await onSpeak(text);
    } finally {
      setSpeakingSentenceIdx(null);
    }
  };

  if (cards.length === 0) {
    return (
      <div className="space-y-6">
        <EmptyState
          onGoAdd={onGoAdd}
          onOpenSettings={onOpenSettings}
          hasGoogleUser={hasGoogleUser}
          onGoogleSignIn={onGoogleSignIn}
          humorEnabled={settings.humorEnabled}
        />
        <JapanExploreHub
          cards={cards}
          onSpeak={onSpeak}
          onAddCard={onAddCard}
          onNotify={onNotify}
        />
      </div>
    );
  }

  const dailyGoal = Math.max(1, settings.dailyGoal || 20);
  const dailyPct = Math.min(100, Math.round((todayReviews / dailyGoal) * 100));
  const dailyQuote = getBatmanQuote();

  // =========================================================================
  // VIEW 1: HOME HUB (Simple Stats + Decks + 5-6 Sentence Mini Stories/News)
  // =========================================================================
  if (activeDeckSession === null) {
    return (
      <div className="space-y-4 animate-pop-in">
        {/* Atmospheric Batman Motivation + Simple Stats Card */}
        <section className="bat-card bat-signal-glow relative overflow-hidden rounded-3xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#d4a64a]/15 text-[#9c6e1b] dark:text-[#e4bb67] text-[11px] font-bold">
                <BatEmblem className="w-3.5 h-2.5" />
                <span>{dailyQuote.tag}</span>
              </div>
              {settings.humorEnabled && (
                <p className="text-xs sm:text-sm font-medium text-[#3b3f48] dark:text-[#d7d5cd] leading-relaxed pt-1">
                  «{dailyQuote.quote}»
                </p>
              )}
            </div>
            <div className="animate-bat-glide shrink-0 w-10 h-10 rounded-2xl bg-[#171b24] dark:bg-[#0f1218] border border-[#d4a64a]/30 flex items-center justify-center text-[#d4a64a]">
              <BatEmblem className="w-6 h-4" />
            </div>
          </div>

          {/* 4 Simple Stats */}
          <div className="grid grid-cols-4 gap-2">
            <div className="p-2.5 rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] text-center">
              <div className="text-lg sm:text-xl font-extrabold text-[#c5584e] dark:text-[#e58a81]">
                {overallStats.due}
              </div>
              <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#8f96a4] font-medium truncate">
                Navbatda
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] text-center">
              <div className="text-lg sm:text-xl font-extrabold text-[#b58428] dark:text-[#e4bb67]">
                {overallStats.learning}
              </div>
              <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#8f96a4] font-medium truncate">
                O‘rganilmoqda
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] text-center">
              <div className="text-lg sm:text-xl font-extrabold text-[#2f855a] dark:text-[#68c798]">
                {overallStats.mastered}
              </div>
              <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#8f96a4] font-medium truncate">
                Yodlangan
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] text-center">
              <div className="text-lg sm:text-xl font-extrabold">
                {overallStats.total}
                <span className="text-[11px] font-semibold text-[#2f855a] dark:text-[#68c798] ml-0.5">
                  ({overallStats.masteredPct}%)
                </span>
              </div>
              <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#8f96a4] font-medium truncate">
                Jami
              </div>
            </div>
          </div>

          {/* Daily Goal Bar */}
          <div className="flex items-center gap-3 pt-0.5">
            <Target className="w-4 h-4 text-[#2f855a] dark:text-[#68c798] shrink-0" />
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="text-[#5a5e67] dark:text-[#9ca3af]">Kunlik patrul maqsadi</span>
                <span className="text-[#2f855a] dark:text-[#68c798]">
                  {todayReviews} / {dailyGoal} ({dailyPct}%)
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#e2dccf] dark:bg-[#222836] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#d4a64a] to-[#3b9b6d] transition-all duration-300"
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Decks Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-extrabold tracking-tight flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#b58428] dark:text-[#d4a64a]" />
              Bo‘limlar (Decks)
            </h2>
            {overallStats.due > 0 && (
              <button
                onClick={() => startDeckSession('Barchasi', false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218] text-xs font-extrabold shadow-sm active:scale-95 transition-all"
              >
                <Play className="w-3 h-3 fill-current" />
                Hammasini boshlash ({overallStats.due})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {deckSummaries.map((deck, idx) => {
              const Icon = DECK_ICONS[idx % DECK_ICONS.length];
              const pct = deck.total > 0 ? Math.round((deck.mastered / deck.total) * 100) : 0;

              return (
                <div
                  key={deck.name}
                  onClick={() => startDeckSession(deck.name, deck.due === 0)}
                  className="bat-card group cursor-pointer rounded-2xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] hover:border-[#d4a64a]/60 p-4 transition-all active:scale-[0.99] space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#d4a64a]/14 text-[#9c6e1b] dark:text-[#e4bb67] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm truncate group-hover:text-[#b58428] dark:group-hover:text-[#d4a64a] transition-colors">
                          {deck.name}
                        </h3>
                        <p className="text-[11px] text-[#6c707a] dark:text-[#8f96a4]">
                          {deck.total} ta so‘z • {pct}% yodlangan
                        </p>
                      </div>
                    </div>

                    {deck.due > 0 ? (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#c5584e]/14 text-[#b5483e] dark:text-[#e58a81] shrink-0">
                        {deck.due} navbatda
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#3b9b6d]/14 text-[#2b7d56] dark:text-[#68c798] shrink-0">
                        Tayyor ✓
                      </span>
                    )}
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-[#e6e0d4] dark:bg-[#222836] overflow-hidden">
                    <div
                      className="h-full bg-[#3b9b6d] dark:bg-[#5cc490] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Authentic Real Japan Hub: Live NHK News, Proverbs & Facts (Zero AI) */}
        <JapanExploreHub
          cards={cards}
          onSpeak={onSpeak}
          onAddCard={onAddCard}
          onNotify={onNotify}
        />

        {/* Optional Deck-based Practice Story Generator (5-6 Sentences) */}
        <section className="bat-card rounded-3xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <BookOpenText className="w-4 h-4 text-[#b58428] dark:text-[#d4a64a]" />
                Bo‘lim so‘zlaringizdan 5–6 gapli Mashq Matni
              </h2>
              <p className="text-xs text-[#6c707a] dark:text-[#8f96a4] mt-0.5">
                O‘z kartalaringizdagi so‘zlarni qisqa hikoya yoki yangilik ichida takrorlash uchun.
              </p>
            </div>
          </div>

          {/* Generator Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-[#efeae0] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836]">
              <button
                type="button"
                onClick={() => setStoryStyle('story')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                  storyStyle === 'story'
                    ? 'bg-[#faf8f3] dark:bg-[#1d222e] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
                    : 'text-[#6c707a] dark:text-[#8f96a4]'
                }`}
              >
                <BookOpenText className="w-3.5 h-3.5" />
                Hikoya
              </button>
              <button
                type="button"
                onClick={() => setStoryStyle('news')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                  storyStyle === 'news'
                    ? 'bg-[#faf8f3] dark:bg-[#1d222e] text-[#9c6e1b] dark:text-[#e4bb67] shadow-sm'
                    : 'text-[#6c707a] dark:text-[#8f96a4]'
                }`}
              >
                <Newspaper className="w-3.5 h-3.5" />
                Yangilik
              </button>
            </div>

            <select
              value={storyDeck}
              onChange={(e) => setStoryDeck(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] text-xs font-semibold focus:outline-none"
            >
              <option value="Barchasi">Bo‘lim: Barchasi</option>
              {deckSummaries.map((d) => (
                <option key={d.name} value={d.name}>
                  Bo‘lim: {d.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleGenerateMiniStory()}
              disabled={isGeneratingStory}
              className="ml-auto w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#d4a64a] hover:bg-[#c5963a] disabled:opacity-60 text-[#0f1218] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
            >
              {isGeneratingStory ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Batkompyuter yozyapti...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  5–6 gapli matn yaratish
                </>
              )}
            </button>
          </div>

          {/* Story History Pills */}
          {stories.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {stories.map((st) => (
                <button
                  key={st.id}
                  onClick={() => setSelectedStoryId(st.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border transition-colors ${
                    activeStory?.id === st.id
                      ? 'bg-[#d4a64a]/18 border-[#d4a64a]/50 text-[#9c6e1b] dark:text-[#e4bb67]'
                      : 'bg-[#f3efe6] dark:bg-[#11151d] border-[#e2dccf] dark:border-[#222836] text-[#6c707a] dark:text-[#8f96a4]'
                  }`}
                >
                  {st.style === 'news' ? '📰' : '📖'} {st.titleUz}
                </button>
              ))}
            </div>
          )}

          {/* Active Mini Story Display */}
          {activeStory && (
            <div className="animate-pop-in rounded-2xl bg-[#f3efe6] dark:bg-[#11151d] border border-[#e2dccf] dark:border-[#222836] p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#e2dccf] dark:border-[#222836]">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#b58428] dark:text-[#d4a64a]">
                    {activeStory.style === 'news' ? '📰 Tokio Mini-Yangiligi' : '📖 Tungi Mini-Hikoya'} •{' '}
                    {activeStory.deck}
                  </span>
                  <h3 className="font-jp font-black text-base sm:text-lg mt-0.5">
                    {activeStory.titleJa}
                  </h3>
                  <p className="text-xs text-[#6c707a] dark:text-[#8f96a4]">
                    {activeStory.titleUz}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSpeakStory(activeStory)}
                  className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                    speakingSentenceIdx === 'all'
                      ? 'bg-[#d4a64a] text-[#0f1218]'
                      : 'bg-[#d4a64a]/15 hover:bg-[#d4a64a]/25 text-[#9c6e1b] dark:text-[#e4bb67]'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Eshitish
                </button>
              </div>

              {/* Toggle Reading & Uzbek Translation */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowStoryReading((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 ${
                    showStoryReading
                      ? 'bg-[#5a6ad4]/12 border-[#5a6ad4]/35 text-[#4655b8] dark:text-[#98a4f2]'
                      : 'bg-[#faf8f3] dark:bg-[#171b24] border-[#e2dccf] dark:border-[#262c3a] text-[#6c707a]'
                  }`}
                >
                  {showStoryReading ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  かな O‘qilishi
                </button>

                <button
                  type="button"
                  onClick={() => setShowStoryUz((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 ${
                    showStoryUz
                      ? 'bg-[#3b9b6d]/12 border-[#3b9b6d]/35 text-[#2b7d56] dark:text-[#68c798]'
                      : 'bg-[#faf8f3] dark:bg-[#171b24] border-[#e2dccf] dark:border-[#262c3a] text-[#6c707a]'
                  }`}
                >
                  <Languages className="w-3 h-3" />
                  O‘zbekcha tarjima
                </button>
              </div>

              {/* 5-6 Sentences */}
              <div className="space-y-2.5">
                {activeStory.sentences.map((sent, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e6e0d4] dark:border-[#222836] flex items-start justify-between gap-2.5"
                  >
                    <div className="space-y-1 flex-1 min-w-0">
                      <p className="font-jp text-sm sm:text-base leading-relaxed font-medium">
                        {highlightVocabulary(sent.ja, activeStory.usedWords)}
                      </p>
                      {showStoryReading && sent.reading && (
                        <p className="font-jp text-xs text-[#6c707a] dark:text-[#8f96a4] leading-relaxed">
                          {sent.reading}
                        </p>
                      )}
                      {showStoryUz && sent.uz && (
                        <p className="text-xs text-[#2f855a] dark:text-[#68c798] leading-relaxed pt-0.5">
                          {sent.uz}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSpeakSentence(sent.ja, idx)}
                      className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                        speakingSentenceIdx === idx
                          ? 'bg-[#d4a64a] text-[#0f1218]'
                          : 'bg-[#efeae0] dark:bg-[#222836] text-[#6c707a] dark:text-[#9ca3af] hover:text-[#d4a64a]'
                      }`}
                      aria-label="Gapni eshitish"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Used Words */}
              {activeStory.usedWords.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-[#6c707a] dark:text-[#8f96a4] font-semibold">
                    Ishlatilgan so‘zlar:
                  </span>
                  {activeStory.usedWords.map((w, i) => (
                    <span
                      key={i}
                      onClick={() => void onSpeak(w)}
                      className="font-jp cursor-pointer px-2 py-0.5 rounded-md bg-[#d4a64a]/14 text-[#9c6e1b] dark:text-[#e4bb67] text-[11px] font-bold"
                    >
                      {w}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: ACTIVE FLASHCARD SESSION
  // =========================================================================
  const sm2Previews = currentCard
    ? RATING_CONFIG.map((cfg) => ({
        ...cfg,
        preview: calculateSm2(currentCard, cfg.rating),
      }))
    : [];

  return (
    <div className="space-y-3.5 animate-pop-in">
      {/* Top Session Bar: Back to Home Decks + Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          onClick={() => setActiveDeckSession(null)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] hover:border-[#d4a64a]/50 text-xs font-bold transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Bo‘limlar</span>
          <span className="text-[#b58428] dark:text-[#d4a64a]">• {activeDeckSession}</span>
        </button>

        <div className="flex items-center gap-1.5 ml-auto flex-wrap">
          <button
            onClick={() => onUpdateSettings({ showReading: !settings.showReading })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              settings.showReading
                ? 'bg-[#5a6ad4]/12 border-[#5a6ad4]/30 text-[#4655b8] dark:text-[#98a4f2]'
                : 'bg-[#faf8f3] dark:bg-[#171b24] border-[#e2dccf] dark:border-[#262c3a] text-[#6c707a] dark:text-[#959ca8]'
            }`}
          >
            {settings.showReading ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span>かな: {settings.showReading ? 'Ko‘rinadi' : 'Yashirin'}</span>
          </button>

          <button
            onClick={() =>
              onUpdateSettings({ ttsSpeed: settings.ttsSpeed === 1 ? 0.85 : 1 })
            }
            title="Ovoz tezligi"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              settings.ttsSpeed === 0.85
                ? 'bg-[#d4a64a]/14 border-[#d4a64a]/35 text-[#9c6e1b] dark:text-[#e4bb67]'
                : 'bg-[#faf8f3] dark:bg-[#171b24] border-[#e2dccf] dark:border-[#262c3a] text-[#6c707a] dark:text-[#959ca8]'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>{settings.ttsSpeed === 0.85 ? '0.85x' : '1.0x'}</span>
          </button>

          <button
            onClick={() => onUpdateSettings({ autoPlay: !settings.autoPlay })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              settings.autoPlay
                ? 'bg-[#3b9b6d]/12 border-[#3b9b6d]/30 text-[#2b7d56] dark:text-[#68c798]'
                : 'bg-[#faf8f3] dark:bg-[#171b24] border-[#e2dccf] dark:border-[#262c3a] text-[#6c707a] dark:text-[#959ca8]'
            }`}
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

      {/* Batman Quip Pill */}
      {settings.humorEnabled && quip && currentCard && (
        <div className="animate-pop-in px-3.5 py-2 rounded-2xl bg-[#d4a64a]/10 border border-[#d4a64a]/25 text-xs sm:text-sm text-[#8a6115] dark:text-[#e4bb67] flex items-center gap-2">
          <BatEmblem className="w-4 h-3 shrink-0" />
          <span>{quip}</span>
        </div>
      )}

      {currentCard ? (
        <div className="space-y-3.5">
          {/* Session Progress */}
          <div className="space-y-1.5 px-1">
            <div className="flex items-center justify-between text-xs text-[#6c707a] dark:text-[#8f96a4]">
              <span>
                {freePracticeMode ? 'Erkin mashq' : 'Mashq progressi'}:{' '}
                <strong className="text-[#22252c] dark:text-[#e5e3dc]">
                  {sessionCompleted} /{' '}
                  {Math.max(sessionTotal, sessionCompleted + activeQueue.length)}
                </strong>{' '}
                ({activeQueue.length} ta qoldi)
              </span>
              <span className="hidden sm:inline">Space — ochish • 1–4 — baho • A — ovoz</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#e6e0d4] dark:bg-[#222836] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#d4a64a] to-[#3b9b6d] transition-all duration-300"
                style={{
                  width: `${
                    sessionTotal > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (sessionCompleted /
                              Math.max(sessionTotal, sessionCompleted + activeQueue.length)) *
                              100
                          )
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>

          {/* 3D Flip Card */}
          <div
            className={`perspective-1200 select-none ${
              swipeAnim === 'left'
                ? 'animate-swipe-left'
                : swipeAnim === 'right'
                ? 'animate-swipe-right'
                : ''
            }`}
            style={{
              transform: dragOffsetX
                ? `translateX(${dragOffsetX}px) rotate(${dragOffsetX * 0.025}deg)`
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
              if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 14) {
                setDragOffsetX(Math.max(-110, Math.min(110, dx)));
              }
            }}
            onTouchEnd={() => {
              if (isFlipped && Math.abs(dragOffsetX) > 75) {
                handleRate(dragOffsetX < 0 ? 1 : 3);
              } else {
                setDragOffsetX(0);
              }
              touchStartRef.current = null;
            }}
          >
            <div
              onClick={() => {
                if (Math.abs(dragOffsetX) < 10) {
                  setIsFlipped((f) => !f);
                }
              }}
              className={`grid grid-cols-1 w-full preserve-3d transition-transform duration-500 cursor-pointer ${
                isFlipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* FRONT FACE */}
              <div className="[grid-area:1/1] backface-hidden bat-card min-h-[330px] sm:min-h-[370px] rounded-3xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] p-5 sm:p-7 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#efeae0] dark:bg-[#222836] text-[#5a5e67] dark:text-[#a8aeb8]">
                    {currentCard.deck || 'Umumiy'}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void playCurrentAudio(currentCard);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 ${
                      isSpeaking
                        ? 'bg-[#d4a64a] text-[#0f1218] shadow-sm'
                        : 'bg-[#d4a64a]/14 hover:bg-[#d4a64a]/24 text-[#9c6e1b] dark:text-[#e4bb67]'
                    }`}
                  >
                    <Volume2 className={`w-4 h-4 ${isSpeaking ? 'animate-pulse' : ''}`} />
                    Eshitish
                  </button>
                </div>

                <div className="my-auto text-center py-6">
                  <div className="font-jp font-black text-5xl sm:text-7xl tracking-tight leading-tight break-words">
                    {currentCard.kanji}
                  </div>
                  {settings.showReading && currentCard.reading && (
                    <div className="font-jp text-xl sm:text-2xl font-medium text-[#b58428] dark:text-[#e4bb67] mt-4">
                      {currentCard.reading}
                    </div>
                  )}
                </div>

                <div className="text-center text-xs text-[#8b8f98] dark:text-[#6f7684]">
                  Ma’nosini ko‘rish uchun kartani bosing
                </div>
              </div>

              {/* BACK FACE */}
              <div className="[grid-area:1/1] backface-hidden rotate-y-180 bat-card min-h-[330px] sm:min-h-[370px] rounded-3xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#d4a64a]/40 dark:border-[#d4a64a]/30 p-5 sm:p-6 flex flex-col">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#e2dccf] dark:border-[#222836]">
                  <div>
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <span className="font-jp font-black text-2xl sm:text-3xl">
                        {currentCard.kanji}
                      </span>
                      {currentCard.reading && (
                        <span className="font-jp text-base sm:text-lg font-semibold text-[#b58428] dark:text-[#e4bb67]">
                          {currentCard.reading}
                        </span>
                      )}
                    </div>
                    <div className="text-lg sm:text-xl font-extrabold text-[#2f855a] dark:text-[#68c798] mt-1">
                      {currentCard.meaning}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void playCurrentAudio(currentCard);
                    }}
                    className="shrink-0 w-10 h-10 rounded-xl bg-[#d4a64a]/15 hover:bg-[#d4a64a]/25 text-[#9c6e1b] dark:text-[#e4bb67] flex items-center justify-center active:scale-95"
                    aria-label="Talaffuzni eshitish"
                  >
                    <Volume2 className={`w-5 h-5 ${isSpeaking ? 'animate-pulse' : ''}`} />
                  </button>
                </div>

                <div className="space-y-3 pt-3.5 text-sm flex-1">
                  {currentCard.mnemonic && (
                    <div className="p-3.5 rounded-2xl bg-[#d4a64a]/10 border border-[#d4a64a]/25">
                      <div className="text-xs font-bold text-[#9c6e1b] dark:text-[#e4bb67] mb-1">
                        🧠 Kanji hikoyasi (Mnemonika)
                      </div>
                      <p className="leading-relaxed text-[#2d3139] dark:text-[#dedcd5]">
                        {currentCard.mnemonic}
                      </p>
                    </div>
                  )}

                  {currentCard.note && (
                    <div className="p-3.5 rounded-2xl bg-[#5a6ad4]/10 border border-[#5a6ad4]/25">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#4250a8] dark:text-[#98a4f2] mb-1">
                        <Lightbulb className="w-3.5 h-3.5" />
                        Farqi / Izoh
                      </div>
                      <p className="leading-relaxed text-[#2d3139] dark:text-[#dedcd5]">
                        {currentCard.note}
                      </p>
                    </div>
                  )}

                  {currentCard.compounds.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#6c707a] dark:text-[#8f96a4] mb-1.5">
                        <Link2 className="w-3.5 h-3.5" />
                        Qo‘shma so‘zlar (Jukugo) — bosib eshiting
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {currentCard.compounds.map((comp, idx) => (
                          <span
                            key={idx}
                            onClick={(e) => {
                              e.stopPropagation();
                              const jpPart = comp.split('(')[0].trim();
                              if (jpPart) void onSpeak(jpPart);
                            }}
                            className="font-jp px-2.5 py-1 rounded-xl text-xs font-medium bg-[#efeae0] dark:bg-[#222836] border border-[#e0d9cb] dark:border-[#2e3545] hover:border-[#d4a64a]/60 transition-colors"
                          >
                            {comp}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {!isFlipped ? (
            <button
              onClick={() => setIsFlipped(true)}
              className="w-full py-4 rounded-2xl bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218] font-extrabold text-base shadow-md active:scale-[0.98] transition-all"
            >
              Javobni ko‘rish
            </button>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {sm2Previews.map(({ rating, label, keyHint, colorClass, preview }) => (
                <button
                  key={rating}
                  onClick={() => handleRate(rating)}
                  className={`flex flex-col items-center justify-center py-3 px-1.5 rounded-2xl border font-semibold transition-all active:scale-95 ${colorClass}`}
                >
                  <span className="text-[11px] opacity-80 mb-0.5">{preview.label}</span>
                  <span className="text-sm font-bold leading-tight">{label}</span>
                  <span className="hidden sm:inline text-[10px] opacity-60 mt-0.5">
                    [{keyHint}]
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Session Complete View */
        <div className="bat-card relative overflow-hidden animate-pop-in rounded-3xl bg-[#faf8f3] dark:bg-[#171b24] border border-[#e2dccf] dark:border-[#262c3a] p-7 sm:p-10 text-center">
          {showConfetti && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-around overflow-hidden h-44">
              {['🦇', '✨', '⚡', '🍵', '⭐', '🌙', '🛡️'].map((emoji, i) => (
                <span
                  key={i}
                  style={{ animationDelay: `${i * 0.1}s` }}
                  className="animate-confetti text-2xl"
                >
                  {emoji}
                </span>
              ))}
            </div>
          )}

          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#3b9b6d]/15 text-[#2f855a] dark:text-[#68c798] flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <h3 className="text-xl sm:text-2xl font-extrabold mb-2">
            Bo‘lim mashqi tugadi! 🦇
          </h3>
          <p className="text-sm text-[#5a5e67] dark:text-[#9ca3af] max-w-md mx-auto mb-6">
            {settings.humorEnabled
              ? getSessionCompleteQuip()
              : 'Hozircha bu bo‘limdagi navbatdagi kartalarni takrorlab bo‘ldingiz.'}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => startDeckSession(activeDeckSession, true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#d4a64a] hover:bg-[#c5963a] text-[#0f1218] font-extrabold text-sm shadow-md active:scale-95 transition-all"
            >
              <RotateCcw className="w-4 h-4" />
              Barcha so‘zlarni hozir erkin mashq qilish
            </button>

            <button
              onClick={() => setActiveDeckSession(null)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-[#efeae0] dark:bg-[#222836] font-semibold text-sm active:scale-95 transition-all"
            >
              ← Bo‘limlarga qaytish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
