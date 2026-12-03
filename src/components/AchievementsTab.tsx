import { useMemo } from 'react';
import { Award, Check, Flame, Lock, PenTool, Sparkles, Target } from 'lucide-react';
import {
  BADGE_DEFINITIONS,
  getDailyQuests,
  getLevelInfo,
  ZEN_LEVELS,
} from '../lib/gamification';
import { Card, XpProgressState } from '../types';

interface AchievementsTabProps {
  cards: Card[];
  progress: XpProgressState;
  streakCount: number;
  todayReviews: number;
}

export function AchievementsTab({
  cards,
  progress,
  streakCount,
  todayReviews,
}: AchievementsTabProps) {
  const levelInfo = useMemo(() => getLevelInfo(progress.totalXp), [progress.totalXp]);
  const quests = useMemo(
    () => getDailyQuests(progress, todayReviews),
    [progress, todayReviews]
  );

  const stats = useMemo(() => {
    const mastered = cards.filter((c) => c.status === 'mastered' || c.interval >= 14).length;
    const learned = cards.filter((c) => c.status !== 'new').length;
    return {
      total: cards.length,
      learned,
      mastered,
    };
  }, [cards]);

  const deckBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; total: number; mastered: number }>();
    for (const c of cards) {
      const name = c.deck || 'Umumiy';
      const entry = map.get(name) || { name, total: 0, mastered: 0 };
      entry.total += 1;
      if (c.status === 'mastered' || c.interval >= 14) entry.mastered += 1;
      map.set(name, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [cards]);

  const unlockedSet = useMemo(() => new Set(progress.unlockedBadges), [progress.unlockedBadges]);

  return (
    <div className="space-y-5 animate-pop-in">
      {/* 1. Zen Level Hero Banner */}
      <section className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#2F6F4E] to-[#1B4332] text-[#EDF1EC] font-jp text-3xl font-black flex items-center justify-center shadow-md shrink-0">
            {levelInfo.current.kanji}
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-[#2F6F4E] dark:text-[#52B788]">
                {levelInfo.current.level}-Daraja
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#C87A2B]/15 dark:bg-[#E0A458]/18 text-[#925413] dark:text-[#E0A458] font-bold tabular-nums">
                {progress.totalXp} XP
              </span>
            </div>
            <h2 className="text-xl font-bold tracking-tight">
              {levelInfo.current.titleJa} — {levelInfo.current.titleUz}
            </h2>
            <div className="space-y-1">
              <div className="w-full h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#2F6F4E] to-[#52B788] rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(5, levelInfo.pct)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-[#5E675D] dark:text-[#95A399] tabular-nums">
                <span>Bugun: +{progress.dailyXp} XP</span>
                <span>
                  {levelInfo.next
                    ? `Keyingi daraja (${levelInfo.next.titleJa}) uchun ${levelInfo.xpNeededForNext} XP`
                    : 'Eng oliy Zen darajasi!'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="p-3 rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center gap-1.5 text-xs text-[#5E675D] dark:text-[#95A399]">
              <Flame className="w-3.5 h-3.5 text-[#C87A2B] dark:text-[#E0A458]" />
              Seriya
            </div>
            <div className="tabular-nums text-xl font-bold mt-0.5">{streakCount} kun</div>
          </div>

          <div className="p-3 rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center gap-1.5 text-xs text-[#5E675D] dark:text-[#95A399]">
              <Sparkles className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
              Rekord Combo
            </div>
            <div className="tabular-nums text-xl font-bold mt-0.5">
              {progress.bestComboAllTime}x
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center gap-1.5 text-xs text-[#5E675D] dark:text-[#95A399]">
              <Award className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788]" />
              Uzoq muddat
            </div>
            <div className="tabular-nums text-xl font-bold mt-0.5">
              {stats.mastered} / {stats.total}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#EDE9DF]/70 dark:bg-[#101613] border border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center gap-1.5 text-xs text-[#5E675D] dark:text-[#95A399]">
              <PenTool className="w-3.5 h-3.5 text-[#C87A2B] dark:text-[#E0A458]" />
              Xattotlik
            </div>
            <div className="tabular-nums text-xl font-bold mt-0.5">
              {progress.sketchPractices} marta
            </div>
          </div>
        </div>
      </section>

      {/* 2. Daily Quests */}
      <section className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Target className="w-4 h-4 text-[#C87A2B] dark:text-[#E0A458]" />
            Kunlik Missiyalar
          </h3>
          <span className="text-[11px] text-[#5E675D] dark:text-[#95A399]">
            Har kuni yangilanadi
          </span>
        </div>

        <div className="space-y-2.5">
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / q.target) * 100));
            return (
              <div
                key={q.id}
                className={`p-3.5 rounded-2xl border ${
                  q.completed
                    ? 'bg-[#2F6F4E]/10 dark:bg-[#52B788]/14 border-[#2F6F4E]/25 dark:border-[#52B788]/30'
                    : 'bg-[#EDE9DF]/60 dark:bg-[#101613] border-black/[0.05] dark:border-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div>
                    <div className="text-sm font-bold flex items-center gap-1.5">
                      {q.completed && (
                        <Check className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                      )}
                      {q.title}
                    </div>
                    <div className="text-xs text-[#5E675D] dark:text-[#95A399]">{q.desc}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-[#2F6F4E]/15 dark:bg-[#52B788]/18 text-[#2F6F4E] dark:text-[#52B788] text-xs font-bold tabular-nums shrink-0">
                    +{q.rewardXp} XP
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <div className="flex-1 h-2 rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        q.completed
                          ? 'bg-[#2F6F4E] dark:bg-[#52B788]'
                          : 'bg-[#C87A2B] dark:bg-[#E0A458]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="tabular-nums text-xs font-semibold">
                    {q.current} / {q.target}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Achievements / Badges */}
      <section className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Award className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
            Yutuq Nishonlari
          </h3>
          <span className="tabular-nums text-xs font-semibold text-[#5E675D] dark:text-[#95A399]">
            {progress.unlockedBadges.length} / {BADGE_DEFINITIONS.length}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {BADGE_DEFINITIONS.map((badge) => {
            const unlocked = unlockedSet.has(badge.id);
            return (
              <div
                key={badge.id}
                className={`p-3.5 rounded-2xl border flex items-center gap-3 transition-all ${
                  unlocked
                    ? 'bg-[#EDE9DF]/70 dark:bg-[#1B2521] border-[#C87A2B]/35 dark:border-[#E0A458]/35'
                    : 'bg-black/[0.02] dark:bg-white/[0.02] border-black/[0.05] dark:border-white/[0.06] opacity-60'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl font-jp text-xl font-black flex items-center justify-center shrink-0 ${
                    unlocked
                      ? 'bg-gradient-to-br from-[#C87A2B] to-[#9E5E1D] dark:from-[#E0A458] dark:to-[#BA7E34] text-white dark:text-[#0E1311]'
                      : 'bg-black/[0.06] dark:bg-white/[0.07] text-[#5E675D] dark:text-[#95A399]'
                  }`}
                >
                  {unlocked ? badge.kanji : <Lock className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold truncate">{badge.title}</span>
                    <span className="tabular-nums text-[10px] font-bold text-[#C87A2B] dark:text-[#E0A458] shrink-0">
                      +{badge.xpReward} XP
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5E675D] dark:text-[#95A399] leading-snug mt-0.5">
                    {badge.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Zen Level Ladder + Deck Mastery */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3">
          <h3 className="text-sm font-bold">Zen Daraja Zinapoyasi</h3>
          <div className="space-y-2">
            {ZEN_LEVELS.map((lvl) => {
              const reached = progress.totalXp >= lvl.minXp;
              const isCurrent = levelInfo.current.level === lvl.level;
              return (
                <div
                  key={lvl.level}
                  className={`px-3 py-2 rounded-xl flex items-center justify-between text-xs ${
                    isCurrent
                      ? 'bg-[#2F6F4E]/14 dark:bg-[#52B788]/18 border border-[#2F6F4E]/35 font-bold'
                      : reached
                        ? 'bg-[#EDE9DF]/60 dark:bg-[#101613]'
                        : 'opacity-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-jp font-bold text-sm w-6 text-center">{lvl.kanji}</span>
                    <span>
                      {lvl.level}. {lvl.titleJa} ({lvl.titleUz})
                    </span>
                  </div>
                  <span className="tabular-nums text-[11px] text-[#5E675D] dark:text-[#95A399]">
                    {lvl.minXp} XP
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] p-5 space-y-3">
          <h3 className="text-sm font-bold">Bo‘limlar bo‘yicha o‘zlashtirish</h3>
          {deckBreakdown.length === 0 ? (
            <p className="text-xs text-[#5E675D] dark:text-[#95A399]">
              Hozircha bo‘limlar mavjud emas.
            </p>
          ) : (
            <div className="space-y-3">
              {deckBreakdown.map((deck) => {
                const pct = deck.total > 0 ? Math.round((deck.mastered / deck.total) * 100) : 0;
                return (
                  <div key={deck.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold truncate">{deck.name}</span>
                      <span className="tabular-nums text-[#5E675D] dark:text-[#95A399]">
                        {deck.mastered}/{deck.total} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full bg-[#2F6F4E] dark:bg-[#52B788] rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
