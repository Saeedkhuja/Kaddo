import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Gauge,
  Lightbulb,
  Link2,
  RotateCcw,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { calculateSm2, isCardDue } from '../lib/sm2';
import { getRatingQuip, getSessionCompleteQuip } from '../lib/humor';
import { Card, ReviewRating, UserSettings } from '../types';
import { EmptyState } from './EmptyState';

interface StudyTabProps {
  cards: Card[];
  settings: UserSettings;
  todayReviews: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
  onSpeak: (text: string) => Promise<void>;
  onGoAdd: () => void;
  onOpenSettings: () => void;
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
      'bg-[#d4943a]/12 hover:bg-[#d4943a]/20 text-[#a9701e] dark:text-[#e3af60] border-[#d4943a]/30',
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

export function StudyTab({
  cards,
  settings,
  todayReviews,
  onUpdateSettings,
  onReviewCard,
  onSpeak,
  onGoAdd,
  onOpenSettings,
  hasGoogleUser,
  onGoogleSignIn,
}: StudyTabProps) {
  const [selectedDeck, setSelectedDeck] = useState<string>('Barchasi');
  const [freePracticeMode, setFreePracticeMode] = useState(false);
  const [sessionQueue, setSessionQueue] = useState<string[]>([]);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionCompleted, setSessionCompleted] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [swipeAnim, setSwipeAnim] = useState<'left' | 'right' | null>(null);
  const [quip, setQuip] = useState<string>('');
  const [showConfetti, setShowConfetti] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const prevDeckContextRef = useRef<string>('');

  const decks = useMemo(() => {
    const unique = Array.from(new Set(cards.map((c) => c.deck || 'Umumiy'))).sort();
    return ['Barchasi', ...unique];
  }, [cards]);

  const deckCards = useMemo(() => {
    if (selectedDeck === 'Barchasi') return cards;
    return cards.filter((c) => (c.deck || 'Umumiy') === selectedDeck);
  }, [cards, selectedDeck]);

  const stats = useMemo(() => {
    const now = Date.now();
    const total = deckCards.length;
    const due = deckCards.filter((c) => isCardDue(c, now)).length;
    const learning = deckCards.filter((c) => c.status === 'learning').length;
    const mastered = deckCards.filter((c) => c.status === 'mastered').length;
    const masteredPct = total > 0 ? Math.round((mastered / total) * 100) : 0;
    return { total, due, learning, mastered, masteredPct };
  }, [deckCards]);

  // Rebuild queue only when deck/mode changes or when queue is empty and new due cards appear
  useEffect(() => {
    const contextKey = `${selectedDeck}|${freePracticeMode}`;
    const contextChanged = prevDeckContextRef.current !== contextKey;
    prevDeckContextRef.current = contextKey;

    if (!contextChanged && sessionQueue.length > 0) {
      return;
    }
    if (!contextChanged && showConfetti) {
      return;
    }

    const now = Date.now();
    const targetCards = freePracticeMode
      ? deckCards
      : deckCards.filter((c) => isCardDue(c, now));

    const ids = targetCards.map((c) => c.id);
    setSessionQueue(ids);
    setSessionTotal(ids.length);
    setSessionCompleted(0);
    setIsFlipped(false);
    setShowConfetti(false);
  }, [selectedDeck, freePracticeMode, deckCards, sessionQueue.length, showConfetti]);

  const activeQueue = useMemo(() => {
    const map = new Map(deckCards.map((c) => [c.id, c]));
    return sessionQueue.filter((id) => map.has(id));
  }, [sessionQueue, deckCards]);

  const currentCard = useMemo(() => {
    if (activeQueue.length === 0) return null;
    return deckCards.find((c) => c.id === activeQueue[0]) || null;
  }, [activeQueue, deckCards]);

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
    if (currentCard && settings.autoPlay) {
      void playCurrentAudio(currentCard);
    }
  }, [currentCard?.id, settings.autoPlay, playCurrentAudio]);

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
  }, [currentCard, isFlipped, handleRate, playCurrentAudio]);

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

  const sm2Previews = currentCard
    ? RATING_CONFIG.map((cfg) => ({
        ...cfg,
        preview: calculateSm2(currentCard, cfg.rating),
      }))
    : [];

  const dailyGoal = Math.max(1, settings.dailyGoal || 20);
  const dailyPct = Math.min(100, Math.round((todayReviews / dailyGoal) * 100));

  return (
    <div className="space-y-3.5">
      {/* Compact Stats Bar */}
      <div className="grid grid-cols-4 gap-2">
        <div className="p-2.5 sm:p-3 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-center">
          <div className="text-lg sm:text-xl font-extrabold text-[#c5584e] dark:text-[#e28279]">
            {stats.due}
          </div>
          <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#959ca8] font-medium truncate">
            Navbatda
          </div>
        </div>
        <div className="p-2.5 sm:p-3 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-center">
          <div className="text-lg sm:text-xl font-extrabold text-[#b87b24] dark:text-[#e3af60]">
            {stats.learning}
          </div>
          <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#959ca8] font-medium truncate">
            O‘rganilmoqda
          </div>
        </div>
        <div className="p-2.5 sm:p-3 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-center">
          <div className="text-lg sm:text-xl font-extrabold text-[#2f855a] dark:text-[#68c798]">
            {stats.mastered}
          </div>
          <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#959ca8] font-medium truncate">
            Yodlangan
          </div>
        </div>
        <div className="p-2.5 sm:p-3 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-center">
          <div className="text-lg sm:text-xl font-extrabold">
            {stats.total}
            <span className="text-[11px] font-semibold text-[#2f855a] dark:text-[#68c798] ml-0.5">
              ({stats.masteredPct}%)
            </span>
          </div>
          <div className="text-[10px] sm:text-xs text-[#6c707a] dark:text-[#959ca8] font-medium truncate">
            Jami so‘zlar
          </div>
        </div>
      </div>

      {/* Daily Goal Compact Strip */}
      <div className="px-3.5 py-2.5 rounded-2xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] flex items-center gap-3">
        <Target className="w-4 h-4 text-[#2f855a] dark:text-[#68c798] shrink-0" />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="text-[#5a5e67] dark:text-[#a8aeb8]">Kunlik maqsad</span>
            <span className="text-[#2f855a] dark:text-[#68c798]">
              {todayReviews} / {dailyGoal} ({dailyPct}%)
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#e6e0d4] dark:bg-[#262c38] overflow-hidden">
            <div
              className="h-full bg-[#3b9b6d] dark:bg-[#5cc490] transition-all duration-300"
              style={{ width: `${dailyPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Controls Row: Deck Filter + Kana + Speed + Auto Audio */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          {decks.map((deck) => (
            <button
              key={deck}
              onClick={() => {
                setSelectedDeck(deck);
                setFreePracticeMode(false);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                selectedDeck === deck
                  ? 'bg-[#c5584e] text-[#faf8f3] shadow-sm'
                  : 'bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#262c38] text-[#5a5e67] dark:text-[#a8aeb8] hover:border-[#c5584e]/40'
              }`}
            >
              {deck}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 ml-auto flex-wrap">
          <button
            onClick={() => onUpdateSettings({ showReading: !settings.showReading })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              settings.showReading
                ? 'bg-[#5a6ad4]/12 border-[#5a6ad4]/30 text-[#4655b8] dark:text-[#98a4f2]'
                : 'bg-[#faf8f3] dark:bg-[#1a1e26] border-[#e4ded2] dark:border-[#262c38] text-[#6c707a] dark:text-[#959ca8]'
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
                ? 'bg-[#d4943a]/12 border-[#d4943a]/30 text-[#a9701e] dark:text-[#e3af60]'
                : 'bg-[#faf8f3] dark:bg-[#1a1e26] border-[#e4ded2] dark:border-[#262c38] text-[#6c707a] dark:text-[#959ca8]'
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
                : 'bg-[#faf8f3] dark:bg-[#1a1e26] border-[#e4ded2] dark:border-[#262c38] text-[#6c707a] dark:text-[#959ca8]'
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

      {/* Casual Humor Quip Pill */}
      {settings.humorEnabled && quip && currentCard && (
        <div className="animate-pop-in px-3.5 py-2 rounded-2xl bg-[#5a6ad4]/10 border border-[#5a6ad4]/25 text-xs sm:text-sm text-[#3f4ca8] dark:text-[#b2bcf5] flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0 text-[#5a6ad4] dark:text-[#8d9af0]" />
          <span>{quip}</span>
        </div>
      )}

      {/* Active Flashcard OR Session Complete */}
      {currentCard ? (
        <div className="space-y-3.5">
          {/* Session Progress */}
          <div className="space-y-1.5 px-1">
            <div className="flex items-center justify-between text-xs text-[#6c707a] dark:text-[#959ca8]">
              <span>
                {freePracticeMode ? 'Erkin mashq' : 'Mashq progressi'}:{' '}
                <strong className="text-[#22252c] dark:text-[#e6e4dd]">
                  {sessionCompleted} /{' '}
                  {Math.max(sessionTotal, sessionCompleted + activeQueue.length)}
                </strong>{' '}
                ({activeQueue.length} ta qoldi)
              </span>
              <span className="hidden sm:inline">Space — ochish • 1–4 — baho • A — ovoz</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#e6e0d4] dark:bg-[#262c38] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#c5584e] to-[#3b9b6d] transition-all duration-300"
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

          {/* 3D Flip Card — CSS Grid stacked so back expands gracefully without cramped scrolling */}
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
              <div className="[grid-area:1/1] backface-hidden min-h-[330px] sm:min-h-[370px] rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#282e3b] shadow-lg p-5 sm:p-7 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#efeae0] dark:bg-[#242934] text-[#5a5e67] dark:text-[#a8aeb8]">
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
                        ? 'bg-[#c5584e] text-[#faf8f3] shadow-sm'
                        : 'bg-[#c5584e]/12 hover:bg-[#c5584e]/20 text-[#b5483e] dark:text-[#e58a81]'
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
                    <div className="font-jp text-xl sm:text-2xl font-medium text-[#c5584e] dark:text-[#e28279] mt-4">
                      {currentCard.reading}
                    </div>
                  )}
                </div>

                <div className="text-center text-xs text-[#8b8f98] dark:text-[#6f7684]">
                  Ma’nosini ko‘rish uchun kartani bosing
                </div>
              </div>

              {/* BACK FACE */}
              <div className="[grid-area:1/1] backface-hidden rotate-y-180 min-h-[330px] sm:min-h-[370px] rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#c5584e]/35 dark:border-[#d4685e]/30 shadow-lg p-5 sm:p-6 flex flex-col">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#e4ded2] dark:border-[#262c38]">
                  <div>
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <span className="font-jp font-black text-2xl sm:text-3xl">
                        {currentCard.kanji}
                      </span>
                      {currentCard.reading && (
                        <span className="font-jp text-base sm:text-lg font-semibold text-[#c5584e] dark:text-[#e28279]">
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
                    className="shrink-0 w-10 h-10 rounded-xl bg-[#c5584e]/12 hover:bg-[#c5584e]/20 text-[#b5483e] dark:text-[#e58a81] flex items-center justify-center active:scale-95"
                    aria-label="Talaffuzni eshitish"
                  >
                    <Volume2 className={`w-5 h-5 ${isSpeaking ? 'animate-pulse' : ''}`} />
                  </button>
                </div>

                <div className="space-y-3 pt-3.5 text-sm flex-1">
                  {currentCard.mnemonic && (
                    <div className="p-3.5 rounded-2xl bg-[#d4943a]/10 border border-[#d4943a]/25">
                      <div className="text-xs font-bold text-[#9c671a] dark:text-[#e3af60] mb-1">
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
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#6c707a] dark:text-[#959ca8] mb-1.5">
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
                            className="font-jp px-2.5 py-1 rounded-xl text-xs font-medium bg-[#efeae0] dark:bg-[#242934] border border-[#e0d9cb] dark:border-[#303746] hover:border-[#c5584e]/50 transition-colors"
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

          {/* Action / Rating Buttons (Thumb-friendly) */}
          {!isFlipped ? (
            <button
              onClick={() => setIsFlipped(true)}
              className="w-full py-4 rounded-2xl bg-[#c5584e] hover:bg-[#b54c42] text-[#faf8f3] font-bold text-base shadow-md active:scale-[0.98] transition-all"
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
        /* Daily Study Complete View */
        <div className="relative overflow-hidden animate-pop-in rounded-3xl bg-[#faf8f3] dark:bg-[#1a1e26] border border-[#e4ded2] dark:border-[#282e3b] p-7 sm:p-10 text-center shadow-lg">
          {showConfetti && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-around overflow-hidden h-44">
              {['🌸', '✨', '🎌', '🍵', '⭐', '⚡', '🌿'].map((emoji, i) => (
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
            Bugungi mashq tugadi! 🎉
          </h3>
          <p className="text-sm text-[#5a5e67] dark:text-[#9ca3af] max-w-md mx-auto mb-6">
            {settings.humorEnabled
              ? getSessionCompleteQuip()
              : 'Hozircha navbatdagi barcha kartalarni takrorlab bo‘ldingiz.'}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => {
                setFreePracticeMode(true);
                const ids = deckCards.map((c) => c.id);
                setSessionQueue(ids);
                setSessionTotal(ids.length);
                setSessionCompleted(0);
                setIsFlipped(false);
                setShowConfetti(false);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#5a6ad4] hover:bg-[#4b5bc4] text-[#faf8f3] font-bold text-sm shadow-md active:scale-95 transition-all"
            >
              <RotateCcw className="w-4 h-4" />
              Barcha so‘zlarni hozir erkin mashq qilish
            </button>

            <button
              onClick={onGoAdd}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-[#efeae0] dark:bg-[#242934] hover:bg-[#e5dfd2] dark:hover:bg-[#2c3340] font-semibold text-sm active:scale-95 transition-all"
            >
              + Yangi so‘z qo‘shish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
