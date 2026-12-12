import { useMemo, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { CheckCircle2, Clock, Folder, Layers, Play, Plus, RotateCw } from 'lucide-react';
import { getUniqueDecks } from '../lib/mnemonic';
import { isCardDue, isCardLearnedForProgress } from '../lib/sm2';
import { Card } from '../types';
import { EmptyState } from './EmptyState';

interface StudyTabProps {
  cards: Card[];
  user: User | null;
  onStartSession: (cardIds: string[], mode: 'learn' | 'test') => void;
  onAddManual: () => void;
  onSignInGoogle: () => void;
}

interface DeckStats {
  name: string;
  total: number;
  learnedCount: number;
  percent: number;
  newCount: number;
  dueReviewCount: number;
  readyCount: number;
}

function buildDeckStats(name: string, list: Card[], now: number): DeckStats {
  let learnedCount = 0;
  let newCount = 0;
  let dueReviewCount = 0;

  for (const c of list) {
    if (isCardLearnedForProgress(c)) learnedCount++;
    if (c.status === 'new') {
      newCount++;
    } else if (isCardDue(c, now)) {
      dueReviewCount++;
    }
  }

  const total = list.length;
  const percent = total > 0 ? Math.round((learnedCount / total) * 100) : 0;
  return {
    name,
    total,
    learnedCount,
    percent,
    newCount,
    dueReviewCount,
    readyCount: dueReviewCount + newCount,
  };
}

export function StudyTab({
  cards,
  user,
  onStartSession,
  onAddManual,
  onSignInGoogle,
}: StudyTabProps) {
  const [selectedDeck, setSelectedDeck] = useState<string>('ALL');

  const decks = useMemo(() => getUniqueDecks(cards), [cards]);

  const { allStats, perDeckStats } = useMemo(() => {
    const now = Date.now();
    const byDeck = new Map<string, Card[]>();
    for (const c of cards) {
      const d = (c.deck || 'Asosiy').trim() || 'Asosiy';
      const arr = byDeck.get(d);
      if (arr) arr.push(c);
      else byDeck.set(d, [c]);
    }

    const deckList: DeckStats[] = [];
    for (const d of decks) {
      const list = byDeck.get(d);
      if (list && list.length > 0) {
        deckList.push(buildDeckStats(d, list, now));
      }
    }

    return {
      allStats: buildDeckStats('Barchasi', cards, now),
      perDeckStats: deckList,
    };
  }, [cards, decks]);

  const scopedCards = useMemo(() => {
    if (selectedDeck === 'ALL') return cards;
    return cards.filter((c) => ((c.deck || 'Asosiy').trim() || 'Asosiy') === selectedDeck);
  }, [cards, selectedDeck]);

  const stats = useMemo(() => {
    const now = Date.now();
    const dueIds: string[] = [];
    const newIds: string[] = [];
    const allIds: string[] = [];

    for (const c of scopedCards) {
      allIds.push(c.id);
      if (c.status === 'new') {
        newIds.push(c.id);
      } else if (isCardDue(c, now)) {
        dueIds.push(c.id);
      }
    }

    const readyTestIds = [...dueIds, ...newIds];
    const activeDeckStats = buildDeckStats(selectedDeck, scopedCards, now);

    return {
      total: scopedCards.length,
      newCount: newIds.length,
      dueReviewCount: dueIds.length,
      percent: activeDeckStats.percent,
      readyTestIds,
      allIds,
    };
  }, [scopedCards, selectedDeck]);

  if (cards.length === 0) {
    return (
      <EmptyState
        user={user}
        onAddManual={onAddManual}
        onSignInGoogle={onSignInGoogle}
      />
    );
  }

  const primaryTestIds =
    stats.readyTestIds.length > 0 ? stats.readyTestIds : stats.allIds;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      {/* Compact Stats */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="app-card rounded-2xl p-4 text-center">
          <div
            className={`text-2xl font-bold ${
              stats.dueReviewCount > 0
                ? 'text-[#C87A2B] dark:text-[#E0A458]'
                : 'text-[#2F6F4E] dark:text-[#52B788]'
            }`}
          >
            {stats.dueReviewCount}
          </div>
          <div className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mt-0.5">
            Kuni kelgan
          </div>
        </div>
        <div className="app-card rounded-2xl p-4 text-center">
          <div className="text-2xl font-bold text-[#141617] dark:text-[#EEF1F2]">
            {stats.newCount}
          </div>
          <div className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mt-0.5">
            Yangi
          </div>
        </div>
        <div className="app-card rounded-2xl p-4 text-center">
          <div className="text-2xl font-bold text-[#141617] dark:text-[#EEF1F2]">
            {stats.percent}%
          </div>
          <div className="text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498] mt-0.5">
            O‘rganilgan ({stats.total})
          </div>
        </div>
      </div>

      {/* Main Test Card */}
      <div className="app-card rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">O‘zingizni test qiling</h1>
            <p className="text-xs text-[#5F676B] dark:text-[#8B9498] mt-1">
              {stats.readyTestIds.length > 0
                ? `Hozir ${stats.readyTestIds.length} ta karta testga tayyor.`
                : `Barcha ${stats.total} ta karta o‘rganilgan (${stats.percent}%).`}
            </p>
          </div>

          {allStats.dueReviewCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E0A458]/18 border border-[#E0A458]/35 text-[#9C6115] dark:text-[#F6C87B] text-xs font-semibold shrink-0">
              <Clock className="w-3.5 h-3.5" />
              {allStats.dueReviewCount} ta vaqti keldi
            </span>
          )}
        </div>

        {/* Deck Status List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#5F676B] dark:text-[#8B9498]">
            <span className="flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5" />
              Decklar holati
            </span>
            <button
              type="button"
              onClick={() => setSelectedDeck('ALL')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                selectedDeck === 'ALL'
                  ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#141617]'
                  : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#5F676B] dark:text-[#8B9498] hover:text-[#141617] dark:hover:text-[#EEF1F2]'
              }`}
            >
              Barchasi ({allStats.total})
            </button>
          </div>

          <div className="space-y-2">
            {perDeckStats.map((deck) => {
              const isSelected = selectedDeck === deck.name;
              const isComplete = deck.percent === 100 && deck.dueReviewCount === 0;
              const hasDue = deck.dueReviewCount > 0;

              return (
                <button
                  key={deck.name}
                  type="button"
                  onClick={() =>
                    setSelectedDeck((cur) => (cur === deck.name ? 'ALL' : deck.name))
                  }
                  className={`w-full text-left p-3 rounded-2xl border transition-all ${
                    isSelected
                      ? 'bg-[#2F6F4E]/[0.08] dark:bg-[#52B788]/[0.10] border-[#2F6F4E] dark:border-[#52B788]'
                      : 'bg-[#F5F6F7] dark:bg-[#101213] border-black/[0.06] dark:border-white/[0.07] hover:border-black/15 dark:hover:border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          hasDue
                            ? 'bg-[#E0A458]/18 text-[#C87A2B] dark:text-[#F6C87B]'
                            : isComplete
                            ? 'bg-[#2F6F4E]/15 dark:bg-[#52B788]/18 text-[#2F6F4E] dark:text-[#52B788]'
                            : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#5F676B] dark:text-[#8B9498]'
                        }`}
                      >
                        {hasDue ? (
                          <Clock className="w-4 h-4" />
                        ) : isComplete ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <Folder className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate text-[#141617] dark:text-[#EEF1F2]">
                          {deck.name}
                        </div>
                        <div className="text-[11px] text-[#5F676B] dark:text-[#8B9498]">
                          {deck.learnedCount} / {deck.total} o‘rganilgan
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasDue && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E0A458]/18 text-[#9C6115] dark:text-[#F6C87B] text-[11px] font-semibold">
                          <Clock className="w-3 h-3" />
                          {deck.dueReviewCount}
                        </span>
                      )}

                      {!hasDue && deck.newCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#5F676B] dark:text-[#8B9498] text-[11px] font-medium">
                          +{deck.newCount} yangi
                        </span>
                      )}

                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          deck.percent === 100
                            ? 'bg-[#2F6F4E]/15 dark:bg-[#52B788]/18 text-[#2F6F4E] dark:text-[#52B788]'
                            : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#141617] dark:text-[#EEF1F2]'
                        }`}
                      >
                        {deck.percent}%
                      </span>
                    </div>
                  </div>

                  {/* Deck progress bar */}
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-black/[0.07] dark:bg-white/[0.07] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        deck.percent === 100 && !hasDue
                          ? 'bg-[#2F6F4E] dark:bg-[#52B788]'
                          : hasDue
                          ? 'bg-[#C87A2B] dark:bg-[#E0A458]'
                          : 'bg-[#2F6F4E]/80 dark:bg-[#52B788]/85'
                      }`}
                      style={{ width: `${deck.percent}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={stats.total === 0}
            onClick={() => onStartSession(primaryTestIds, 'test')}
            className="w-full py-3.5 rounded-2xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#65C799] text-white dark:text-[#141617] font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] shadow-sm disabled:opacity-40"
          >
            <Play className="w-4 h-4 fill-current" />
            {stats.readyTestIds.length > 0
              ? `Testni boshlash (${stats.readyTestIds.length})`
              : `Barchasini test qilish (${stats.total})`}
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={stats.total === 0}
              onClick={() => onStartSession(stats.allIds, 'learn')}
              className="py-2.5 px-4 rounded-xl bg-black/[0.05] hover:bg-black/[0.08] dark:bg-white/[0.07] dark:hover:bg-white/[0.11] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40"
            >
              <Layers className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
              Flipcard ko‘rib chiqish
            </button>

            {stats.readyTestIds.length > 0 && stats.readyTestIds.length < stats.total ? (
              <button
                type="button"
                onClick={() => onStartSession(stats.allIds, 'test')}
                className="py-2.5 px-4 rounded-xl bg-black/[0.05] hover:bg-black/[0.08] dark:bg-white/[0.07] dark:hover:bg-white/[0.11] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Hammasidan test ({stats.total})
              </button>
            ) : (
              <button
                type="button"
                onClick={onAddManual}
                className="py-2.5 px-4 rounded-xl bg-black/[0.05] hover:bg-black/[0.08] dark:bg-white/[0.07] dark:hover:bg-white/[0.11] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Karta qo‘shish
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
