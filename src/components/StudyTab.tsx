import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  Link2,
  RotateCcw,
  Sparkles,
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
      'bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/30',
  },
  {
    rating: 2,
    label: 'Qiyin',
    keyHint: '2',
    colorClass:
      'bg-amber-500/12 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/30',
  },
  {
    rating: 3,
    label: 'Yaxshi',
    keyHint: '3',
    colorClass:
      'bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  },
  {
    rating: 4,
    label: 'Oson',
    keyHint: '4',
    colorClass:
      'bg-sky-500/12 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 border-sky-500/30',
  },
];

export function StudyTab({
  cards,
  settings,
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

  // Touch gesture state
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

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

  // Rebuild queue when deck or mode changes, or when new due cards appear while queue is empty
  useEffect(() => {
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
  }, [selectedDeck, freePracticeMode, deckCards.length]);

  // Filter out deleted cards from active sessionQueue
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

  // Auto-play audio when card changes and autoPlay is enabled
  useEffect(() => {
    if (currentCard && settings.autoPlay) {
      void playCurrentAudio(currentCard);
    }
  }, [currentCard?.id, settings.autoPlay]);

  const handleRate = useCallback(
    (rating: ReviewRating) => {
      if (!currentCard || swipeAnim) return;

      // Subtle haptic feedback on mobile devices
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
          // "1 — Qayta": re-insert after 2 cards inside the same session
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

  // Keyboard shortcuts: Space (flip), 1-4 (rate), A (audio)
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

  // Empty dictionary state -> redirect directly to "+ So'z qo'shish"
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

  return (
    <div className="space-y-4">
      {/* Compact Stats Bar */}
      <div className="grid grid-cols-4 gap-2">
        <div className="p-2.5 sm:p-3 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/90 text-center">
          <div className="text-lg sm:text-xl font-extrabold text-rose-500">{stats.due}</div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
            Navbatda
          </div>
        </div>
        <div className="p-2.5 sm:p-3 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/90 text-center">
          <div className="text-lg sm:text-xl font-extrabold text-amber-500">{stats.learning}</div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
            O‘rganilmoqda
          </div>
        </div>
        <div className="p-2.5 sm:p-3 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/90 text-center">
          <div className="text-lg sm:text-xl font-extrabold text-emerald-500">
            {stats.mastered}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
            Yodlangan
          </div>
        </div>
        <div className="p-2.5 sm:p-3 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/90 text-center">
          <div className="text-lg sm:text-xl font-extrabold text-slate-800 dark:text-slate-100">
            {stats.total}
            <span className="text-[11px] font-semibold text-emerald-500 ml-0.5">
              ({stats.masteredPct}%)
            </span>
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
            Jami so‘zlar
          </div>
        </div>
      </div>

      {/* Controls Row: Deck Filter + Kana + Auto Audio */}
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
                  ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/25'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-rose-500/40'
              }`}
            >
              {deck}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          <button
            onClick={() => onUpdateSettings({ showReading: !settings.showReading })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              settings.showReading
                ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-600 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            {settings.showReading ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>かな: {settings.showReading ? 'Ko‘rinadi' : 'Yashirin'}</span>
          </button>

          <button
            onClick={() => onUpdateSettings({ autoPlay: !settings.autoPlay })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              settings.autoPlay
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            {settings.autoPlay ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>Avto-ovoz</span>
          </button>
        </div>
      </div>

      {/* Casual Humor Quip Pill */}
      {settings.humorEnabled && quip && currentCard && (
        <div className="animate-pop-in px-3.5 py-2 rounded-2xl bg-indigo-500/8 dark:bg-indigo-500/12 border border-indigo-500/20 text-xs sm:text-sm text-indigo-700 dark:text-indigo-200 flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0 text-indigo-500" />
          <span>{quip}</span>
        </div>
      )}

      {/* Active Flashcard OR Session Complete */}
      {currentCard ? (
        <div className="space-y-4">
          {/* Progress indicator */}
          <div className="space-y-1.5 px-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                {freePracticeMode ? 'Erkin mashq' : 'Mashq progressi'}:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {sessionCompleted} / {Math.max(sessionTotal, sessionCompleted + activeQueue.length)}
                </strong>{' '}
                ({activeQueue.length} ta qoldi)
              </span>
              <span className="hidden sm:inline">Space — ochish • 1–4 — baho • A — ovoz</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-rose-500 to-emerald-500 transition-all duration-300"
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
              transform: dragOffsetX ? `translateX(${dragOffsetX}px) rotate(${dragOffsetX * 0.03}deg)` : undefined,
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
              if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 12) {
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
              className={`relative w-full min-h-[340px] sm:min-h-[380px] preserve-3d transition-transform duration-500 cursor-pointer ${
                isFlipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* FRONT FACE */}
              <div className="backface-hidden absolute inset-0 rounded-3xl bg-white dark:bg-gradient-to-b dark:from-slate-900 dark:to-slate-900/95 border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-7 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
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
                        ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30'
                        : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <Volume2 className={`w-4 h-4 ${isSpeaking ? 'animate-pulse' : ''}`} />
                    Eshitish
                  </button>
                </div>

                <div className="my-auto text-center py-6">
                  <div className="font-jp font-black text-5xl sm:text-7xl tracking-tight text-slate-900 dark:text-white leading-tight break-words">
                    {currentCard.kanji}
                  </div>
                  {settings.showReading && currentCard.reading && (
                    <div className="font-jp text-xl sm:text-2xl font-medium text-rose-500 dark:text-rose-400 mt-4">
                      {currentCard.reading}
                    </div>
                  )}
                </div>

                <div className="text-center text-xs text-slate-400 dark:text-slate-500">
                  Ma’nosini ko‘rish uchun kartani bosing
                </div>
              </div>

              {/* BACK FACE */}
              <div className="backface-hidden rotate-y-180 absolute inset-0 rounded-3xl bg-white dark:bg-gradient-to-b dark:from-slate-900 dark:to-[#0f1628] border border-rose-500/30 dark:border-rose-500/25 shadow-xl p-5 sm:p-6 flex flex-col overflow-y-auto">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                  <div>
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <span className="font-jp font-black text-2xl sm:text-3xl text-slate-900 dark:text-white">
                        {currentCard.kanji}
                      </span>
                      {currentCard.reading && (
                        <span className="font-jp text-base sm:text-lg font-semibold text-rose-500 dark:text-rose-400">
                          {currentCard.reading}
                        </span>
                      )}
                    </div>
                    <div className="text-lg sm:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                      {currentCard.meaning}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void playCurrentAudio(currentCard);
                    }}
                    className="shrink-0 w-10 h-10 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center active:scale-95"
                    aria-label="Talaffuzni eshitish"
                  >
                    <Volume2 className={`w-5 h-5 ${isSpeaking ? 'animate-pulse' : ''}`} />
                  </button>
                </div>

                <div className="space-y-3 pt-3.5 text-sm flex-1">
                  {currentCard.mnemonic && (
                    <div className="p-3 rounded-2xl bg-amber-500/8 dark:bg-amber-500/10 border border-amber-500/20">
                      <div className="text-xs font-bold text-amber-700 dark:text-amber-300 mb-1">
                        🧠 Kanji hikoyasi (Mnemonika)
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        {currentCard.mnemonic}
                      </p>
                    </div>
                  )}

                  {currentCard.note && (
                    <div className="p-3 rounded-2xl bg-sky-500/8 dark:bg-sky-500/10 border border-sky-500/20">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 mb-1">
                        <Lightbulb className="w-3.5 h-3.5" />
                        Farqi / Izoh
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        {currentCard.note}
                      </p>
                    </div>
                  )}

                  {currentCard.compounds.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                        <Link2 className="w-3.5 h-3.5" />
                        Qo‘shma so‘zlar (Jukugo)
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
                            className="font-jp px-2.5 py-1 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-500/40"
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
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 text-white font-bold text-base shadow-lg shadow-rose-500/20 active:scale-[0.98] transition-all"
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
        <div className="relative overflow-hidden animate-pop-in rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 sm:p-10 text-center shadow-xl">
          {showConfetti && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-around overflow-hidden h-44">
              {['🌸', '✨', '🎌', '🔥', '🍵', '⭐', '⚡'].map((emoji, i) => (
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

          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <h3 className="text-xl sm:text-2xl font-extrabold mb-2">
            Bugungi mashq tugadi! 🎉
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto mb-6">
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
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-600 hover:to-violet-600 text-white font-bold text-sm shadow-lg shadow-indigo-500/20 active:scale-95 transition-all"
            >
              <RotateCcw className="w-4 h-4" />
              Barcha so‘zlarni hozir erkin mashq qilish
            </button>

            <button
              onClick={onGoAdd}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold text-sm active:scale-95 transition-all"
            >
              + Yangi so‘z qo‘shish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
