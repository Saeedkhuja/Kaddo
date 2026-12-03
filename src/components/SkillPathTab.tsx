import { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Check,
  Flame,
  GraduationCap,
  Lock,
  Play,
  ShieldCheck,
  Sprout,
  Star,
  Target,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import {
  buildDeckStages,
  getDailyQuests,
  getLevelInfo,
  ProgressMutationInput,
} from '../lib/gamification';
import { getZenQuote } from '../lib/humor';
import { isCardDue } from '../lib/sm2';
import {
  Card,
  ReviewRating,
  SkillStage,
  StudyPhase,
  UserSettings,
  XpProgressState,
} from '../types';
import { EmptyState } from './EmptyState';
import { LessonSession } from './LessonSession';
import { ZenEmblem } from './ZenEmblem';

interface SkillPathTabProps {
  cards: Card[];
  settings: UserSettings;
  progress: XpProgressState;
  todayReviews: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onToggleFreePath: (enabled: boolean) => void;
  onMarkLearned: (cardId: string) => void;
  onReviewCard: (cardId: string, rating: ReviewRating) => void;
  onRecordProgress: (input: ProgressMutationInput) => void;
  onSpeak: (text: string) => Promise<void>;
  onQuickAddPack: (newCards: Card[], packTitle: string) => void;
  onGoAdd: () => void;
  onOpenSettings: () => void;
  hasGoogleUser: boolean;
  onGoogleSignIn: () => void;
}

interface ActiveSessionConfig {
  title: string;
  stageKey: string | null;
  isCheckpoint: boolean;
  initialPhase: StudyPhase;
  sessionCards: Card[];
}

export function SkillPathTab({
  cards,
  settings,
  progress,
  todayReviews,
  onUpdateSettings,
  onToggleFreePath,
  onMarkLearned,
  onReviewCard,
  onRecordProgress,
  onSpeak,
  onQuickAddPack,
  onGoAdd,
  onOpenSettings,
  hasGoogleUser,
  onGoogleSignIn,
}: SkillPathTabProps) {
  const [selectedDeck, setSelectedDeck] = useState<string>('');
  const [inspectedStage, setInspectedStage] = useState<SkillStage | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveSessionConfig | null>(null);

  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const deckSummaries = useMemo(() => {
    const now = Date.now();
    const map = new Map<
      string,
      { name: string; total: number; newCount: number; due: number; mastered: number }
    >();
    for (const c of cards) {
      const name = c.deck || 'Umumiy';
      const entry = map.get(name) || { name, total: 0, newCount: 0, due: 0, mastered: 0 };
      entry.total += 1;
      if (c.status === 'new') entry.newCount += 1;
      if (isCardDue(c, now)) entry.due += 1;
      if (c.status === 'mastered' || c.interval >= 14) entry.mastered += 1;
      map.set(name, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  }, [cards]);

  const activeDeckName =
    selectedDeck && deckSummaries.some((d) => d.name === selectedDeck)
      ? selectedDeck
      : deckSummaries[0]?.name || 'Umumiy';

  const activeDeckInfo = deckSummaries.find((d) => d.name === activeDeckName) || null;

  const stages = useMemo(
    () => buildDeckStages(cards, activeDeckName, progress),
    [cards, activeDeckName, progress]
  );

  const dueQueueCards = useMemo(() => {
    const now = Date.now();
    return cards
      .filter((c) => c.status !== 'new' && isCardDue(c, now))
      .slice(0, 20);
  }, [cards]);

  const allNewCards = useMemo(
    () => cards.filter((c) => c.status === 'new').slice(0, 10),
    [cards]
  );

  const levelInfo = useMemo(() => getLevelInfo(progress.totalXp), [progress.totalXp]);
  const quests = useMemo(
    () => getDailyQuests(progress, todayReviews),
    [progress, todayReviews]
  );

  const launchStage = (stage: SkillStage, phase: StudyPhase) => {
    const stageCards = stage.cardIds
      .map((id) => cardMap.get(id))
      .filter((c): c is Card => Boolean(c));
    if (stageCards.length === 0) return;
    setInspectedStage(null);
    setActiveSession({
      title: stage.title,
      stageKey: stage.key,
      isCheckpoint: stage.kind === 'checkpoint',
      initialPhase: phase,
      sessionCards: stageCards,
    });
  };

  if (cards.length === 0) {
    return (
      <EmptyState
        onGoAdd={onGoAdd}
        onOpenSettings={onOpenSettings}
        onQuickAddPack={onQuickAddPack}
        hasGoogleUser={hasGoogleUser}
        onGoogleSignIn={onGoogleSignIn}
        humorEnabled={settings.humorEnabled}
      />
    );
  }

  // =========================================================================
  // ACTIVE LESSON / TEST SESSION VIEW
  // =========================================================================
  if (activeSession) {
    const currentIdx = activeSession.stageKey
      ? stages.findIndex((s) => s.key === activeSession.stageKey)
      : -1;
    const nextStage =
      currentIdx >= 0 && currentIdx + 1 < stages.length ? stages[currentIdx + 1] : null;

    return (
      <LessonSession
        key={`${activeSession.stageKey || 'quick'}:${activeSession.initialPhase}:${activeSession.title}`}
        title={activeSession.title}
        stageKey={activeSession.stageKey}
        isCheckpoint={activeSession.isCheckpoint}
        initialPhase={activeSession.initialPhase}
        sessionCards={activeSession.sessionCards}
        allCards={cards}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onMarkLearned={onMarkLearned}
        onReviewCard={onReviewCard}
        onRecordProgress={onRecordProgress}
        onSpeak={onSpeak}
        onExit={() => setActiveSession(null)}
        nextStageTitle={nextStage?.title}
        onNextStage={
          nextStage
            ? () =>
                launchStage(
                  nextStage,
                  nextStage.newCount > 0 && nextStage.kind === 'lesson' ? 'learn' : 'test'
                )
            : undefined
        }
      />
    );
  }

  const dailyGoal = Math.max(1, settings.dailyGoal || 20);
  const dailyGoalPct = Math.min(100, Math.round((todayReviews / dailyGoal) * 100));
  const dailyQuote = getZenQuote();

  // First unlocked, incomplete stage gets the glowing "Current" stone beacon
  const currentActiveStageKey =
    stages.find((s) => s.isUnlocked && !s.isCompleted)?.key || stages[0]?.key;

  // Alternating horizontal offsets along the Zen stepping-stone path
  const STONE_OFFSETS = [0, 48, 0, -48];

  return (
    <div className="space-y-5 animate-pop-in">
      {/* 1. Zen Level & Daily Quests Summary */}
      <section className="zen-card rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.07] dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
        {settings.humorEnabled && (
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-black/[0.06] dark:border-white/[0.07]">
            <div className="flex items-center gap-2 min-w-0">
              <ZenEmblem className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788] shrink-0" />
              <p className="text-xs text-[#5E675D] dark:text-[#95A399] truncate">
                <span className="font-jp font-semibold text-[#1E241E] dark:text-[#EDF1EC] mr-1.5">
                  {dailyQuote.ja}
                </span>
                — {dailyQuote.quote}
              </p>
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#5E675D] dark:text-[#95A399] shrink-0">
              {dailyQuote.tag}
            </span>
          </div>
        )}

        {/* Top Row: Level Crest + Daily Goal + Quick Review CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#2F6F4E]/20 to-[#C87A2B]/15 border border-[#2F6F4E]/25 dark:border-[#52B788]/30 flex items-center justify-center font-jp text-2xl font-black text-[#2F6F4E] dark:text-[#52B788] shrink-0">
              {levelInfo.current.kanji}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold">
                  {levelInfo.current.level}-daraja • {levelInfo.current.titleJa}
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#2F6F4E]/12 dark:bg-[#52B788]/15 text-[#2F6F4E] dark:text-[#52B788]">
                  {levelInfo.current.titleUz}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-36 sm:w-44 h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#2F6F4E] dark:bg-[#52B788] rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(5, levelInfo.pct)}%` }}
                  />
                </div>
                <span className="tabular-nums text-[11px] text-[#5E675D] dark:text-[#95A399]">
                  {levelInfo.next
                    ? `Keyingi darajaga ${levelInfo.xpNeededForNext} XP`
                    : 'Eng yuqori daraja!'}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Daily Review / Learn CTA */}
          <div className="flex items-center gap-2">
            {dueQueueCards.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setActiveSession({
                    title: 'Tezkor Kunlik Takrorlash',
                    stageKey: null,
                    isCheckpoint: false,
                    initialPhase: 'test',
                    sessionCards: dueQueueCards,
                  })
                }
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-[#C87A2B] hover:bg-[#B26A22] dark:bg-[#E0A458] dark:hover:bg-[#EBB671] text-white dark:text-[#0E1311] font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
              >
                <Zap className="w-3.5 h-3.5" />
                Navbatdagi takrorlash ({dueQueueCards.length})
              </button>
            ) : allNewCards.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setActiveSession({
                    title: 'Tezkor Yangi So‘zlar',
                    stageKey: null,
                    isCheckpoint: false,
                    initialPhase: 'learn',
                    sessionCards: allNewCards,
                  })
                }
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
              >
                <Sprout className="w-3.5 h-3.5" />
                Yangi so‘z o‘rganish ({allNewCards.length})
              </button>
            ) : null}
          </div>
        </div>

        {/* Daily Quests Compact Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / q.target) * 100));
            return (
              <div
                key={q.id}
                className={`p-2.5 rounded-2xl border transition-colors ${
                  q.completed
                    ? 'bg-[#2F6F4E]/10 dark:bg-[#52B788]/14 border-[#2F6F4E]/25 dark:border-[#52B788]/30'
                    : 'bg-[#EDE9DF]/60 dark:bg-[#101613] border-black/[0.05] dark:border-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold mb-1">
                  <span className="truncate flex items-center gap-1">
                    {q.completed ? (
                      <Check className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#52B788] shrink-0" />
                    ) : (
                      <Target className="w-3.5 h-3.5 text-[#C87A2B] dark:text-[#E0A458] shrink-0" />
                    )}
                    {q.title}
                  </span>
                  <span className="tabular-nums text-[10px] font-bold text-[#2F6F4E] dark:text-[#52B788] shrink-0">
                    +{q.rewardXp} XP
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        q.completed
                          ? 'bg-[#2F6F4E] dark:bg-[#52B788]'
                          : 'bg-[#C87A2B] dark:bg-[#E0A458]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="tabular-nums text-[10px] text-[#5E675D] dark:text-[#95A399]">
                    {q.current}/{q.target}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Daily Goal Subtle Footer */}
        {settings.dailyGoalEnabled && (
          <div className="flex items-center justify-between gap-3 text-[11px] text-[#5E675D] dark:text-[#95A399]">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#C87A2B] dark:text-[#E0A458]" />
              Kunlik maqsad:{' '}
              <strong className="text-[#1E241E] dark:text-[#EDF1EC] tabular-nums">
                {todayReviews} / {dailyGoal}
              </strong>{' '}
              ({dailyGoalPct}%)
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[#2F6F4E] dark:text-[#52B788] font-semibold hover:underline"
            >
              Maqsadni sozlash
            </button>
          </div>
        )}
      </section>

      {/* 2. Chapter (Deck) Selector */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {deckSummaries.map((deck) => {
          const isActive = deck.name === activeDeckName;
          const pct = deck.total > 0 ? Math.round((deck.mastered / deck.total) * 100) : 0;
          return (
            <button
              key={deck.name}
              type="button"
              onClick={() => {
                setSelectedDeck(deck.name);
                setInspectedStage(null);
              }}
              className={`shrink-0 px-3.5 py-2 rounded-2xl border text-left transition-all ${
                isActive
                  ? 'bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] border-transparent shadow-sm'
                  : 'bg-[#FFFDF9] dark:bg-[#161D1A] border-black/[0.08] dark:border-white/[0.08] hover:border-[#2F6F4E]/40'
              }`}
            >
              <div className="text-xs font-bold flex items-center gap-1.5">
                <span>{deck.name}</span>
                {deck.due > 0 && (
                  <span
                    className={`tabular-nums px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      isActive
                        ? 'bg-white/20 dark:bg-black/20'
                        : 'bg-[#C87A2B]/15 text-[#925413] dark:text-[#E0A458]'
                    }`}
                  >
                    {deck.due}
                  </span>
                )}
              </div>
              <div
                className={`text-[10px] tabular-nums mt-0.5 ${
                  isActive ? 'opacity-85' : 'text-[#5E675D] dark:text-[#95A399]'
                }`}
              >
                {deck.total} so‘z • {pct}% uzoq muddat
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Active Chapter Header + Stepping-Stone Skill Path */}
      {activeDeckInfo && (
        <section className="zen-card zen-sand-pattern rounded-3xl bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/[0.08] dark:border-white/[0.08] p-4 sm:p-6 space-y-6">
          {/* Chapter Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-black/[0.06] dark:border-white/[0.07]">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#2F6F4E] dark:text-[#52B788]">
                Zen Bog‘i Yo‘lagi • Bo‘lim
              </div>
              <h2 className="text-xl font-bold tracking-tight mt-0.5">{activeDeckInfo.name}</h2>
              <p className="text-xs text-[#5E675D] dark:text-[#95A399] mt-0.5 tabular-nums">
                {stages.length} ta bosqich • {activeDeckInfo.newCount} yangi •{' '}
                {activeDeckInfo.due} test navbatida
              </p>
            </div>

            <button
              type="button"
              onClick={() => onToggleFreePath(!progress.freePathMode)}
              className={`self-start sm:self-auto px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                progress.freePathMode
                  ? 'bg-[#2F6F4E]/14 dark:bg-[#52B788]/18 border-[#2F6F4E]/35 text-[#2F6F4E] dark:text-[#52B788]'
                  : 'bg-[#EDE9DF]/70 dark:bg-[#101613] border-black/[0.08] dark:border-white/[0.08] text-[#5E675D] dark:text-[#95A399]'
              }`}
            >
              {progress.freePathMode ? (
                <>
                  <Unlock className="w-3.5 h-3.5" />
                  Erkin kirish: Yoniq
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  Tartibli yo‘l
                </>
              )}
            </button>
          </div>

          {/* Winding Stepping-Stone Nodes */}
          <div className="relative py-4 flex flex-col items-center gap-7">
            {stages.map((stage, idx) => {
              const offsetPx = STONE_OFFSETS[idx % STONE_OFFSETS.length];
              const nextOffsetPx =
                idx + 1 < stages.length ? STONE_OFFSETS[(idx + 1) % STONE_OFFSETS.length] : offsetPx;
              const isCurrent = stage.key === currentActiveStageKey;
              const isCheckpoint = stage.kind === 'checkpoint';

              return (
                <div key={stage.key} className="relative flex flex-col items-center w-full max-w-xs">
                  {/* Connector line to next stepping stone */}
                  {idx < stages.length - 1 && (
                    <svg
                      className="pointer-events-none absolute top-[62px] w-40 h-14 overflow-visible"
                      viewBox="-80 0 160 56"
                      aria-hidden="true"
                    >
                      <path
                        d={`M ${offsetPx} 0 C ${offsetPx} 28, ${nextOffsetPx} 28, ${nextOffsetPx} 56`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeDasharray={stage.isCompleted ? '0' : '5 5'}
                        className={
                          stage.isCompleted
                            ? 'text-[#2F6F4E]/45 dark:text-[#52B788]/45'
                            : 'text-black/15 dark:text-white/15'
                        }
                      />
                    </svg>
                  )}

                  {/* Stepping Stone Button */}
                  <div
                    className="relative flex flex-col items-center"
                    style={{ transform: `translateX(${offsetPx}px)` }}
                  >
                    {isCurrent && (
                      <div className="mb-1.5 px-2.5 py-0.5 rounded-full bg-[#2F6F4E] dark:bg-[#52B788] text-white dark:text-[#0E1311] text-[10px] font-bold shadow-sm">
                        Boshlash
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (!stage.isUnlocked) return;
                        setInspectedStage((prev) =>
                          prev?.key === stage.key ? null : stage
                        );
                      }}
                      disabled={!stage.isUnlocked}
                      className={`relative w-[74px] h-[74px] rounded-[24px] flex flex-col items-center justify-center transition-all border-2 ${
                        !stage.isUnlocked
                          ? 'bg-[#EDE9DF]/70 dark:bg-[#101613] border-black/10 dark:border-white/10 text-[#5E675D]/55 dark:text-[#95A399]/45 cursor-not-allowed'
                          : stage.isCompleted
                            ? isCheckpoint
                              ? 'bg-gradient-to-br from-[#C87A2B] to-[#9E5E1D] dark:from-[#E0A458] dark:to-[#BA7E34] border-[#F6E2BE]/40 text-white dark:text-[#0E1311] shadow-md hover:scale-105 active:scale-95'
                              : 'bg-gradient-to-br from-[#2F6F4E] to-[#23543A] dark:from-[#52B788] dark:to-[#3A9469] border-white/25 text-white dark:text-[#0E1311] shadow-md hover:scale-105 active:scale-95'
                            : isCurrent
                              ? 'animate-zen-pulse bg-[#FFFDF9] dark:bg-[#1E2723] border-[#2F6F4E] dark:border-[#52B788] text-[#2F6F4E] dark:text-[#52B788] shadow-lg hover:scale-105 active:scale-95'
                              : 'bg-[#FFFDF9] dark:bg-[#1E2723] border-[#2F6F4E]/45 dark:border-[#52B788]/45 text-[#2F6F4E] dark:text-[#52B788] hover:scale-105 active:scale-95'
                      }`}
                    >
                      {!stage.isUnlocked ? (
                        <Lock className="w-6 h-6" />
                      ) : isCheckpoint ? (
                        <ShieldCheck className="w-7 h-7" />
                      ) : stage.isCompleted ? (
                        <Check className="w-7 h-7 stroke-[2.5]" />
                      ) : (
                        <Play className="w-6 h-6 fill-current ml-0.5" />
                      )}

                      {stage.dueCount > 0 && stage.isUnlocked && !stage.isCompleted && (
                        <span className="tabular-nums absolute -top-2 -right-2 min-w-[22px] h-[22px] px-1 rounded-full bg-[#C87A2B] dark:bg-[#E0A458] text-white dark:text-[#0E1311] text-[10px] font-bold flex items-center justify-center shadow">
                          {stage.dueCount}
                        </span>
                      )}
                    </button>

                    {/* Stars for Completed Stages */}
                    {stage.isCompleted && (
                      <div className="flex items-center gap-0.5 mt-1.5">
                        {[1, 2, 3].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              s <= stage.stars
                                ? 'text-[#C87A2B] dark:text-[#E0A458] fill-current'
                                : 'text-black/15 dark:text-white/15'
                            }`}
                          />
                        ))}
                      </div>
                    )}

                    <div className="mt-1 text-center max-w-[190px]">
                      <div className="text-xs font-bold leading-tight">{stage.title}</div>
                      <div className="text-[11px] text-[#5E675D] dark:text-[#95A399] tabular-nums">
                        {stage.cardIds.length} ta so‘z
                        {stage.newCount > 0 ? ` • ${stage.newCount} yangi` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Stage Action Modal / Sheet when user clicks an unlocked node */}
      {inspectedStage && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 zen-glass p-0 sm:p-4"
          onClick={() => setInspectedStage(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-pop-in w-full sm:max-w-md bg-[#FFFDF9] dark:bg-[#161D1A] border border-black/10 dark:border-white/12 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2F6F4E] dark:text-[#52B788]">
                  {inspectedStage.kind === 'checkpoint' ? 'Bosqich sinovi' : 'Dars bosqichi'}
                </div>
                <h3 className="text-lg font-bold mt-0.5">{inspectedStage.title}</h3>
                <p className="text-xs text-[#5E675D] dark:text-[#95A399] mt-0.5 tabular-nums">
                  {inspectedStage.cardIds.length} ta so‘z • {inspectedStage.newCount} ta yangi •{' '}
                  {inspectedStage.masteredCount} ta uzoq muddatda
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedStage(null)}
                className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/[0.08] flex items-center justify-center text-[#5E675D] dark:text-[#95A399]"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Preview Kanji Chips */}
            <div className="flex flex-wrap gap-1.5">
              {inspectedStage.cardIds.slice(0, 10).map((id) => {
                const c = cardMap.get(id);
                if (!c) return null;
                return (
                  <span
                    key={id}
                    className="px-2.5 py-1 rounded-xl bg-[#EDE9DF]/75 dark:bg-[#101613] border border-black/[0.06] dark:border-white/[0.07] font-jp text-xs font-semibold"
                  >
                    {c.kanji}
                  </span>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => launchStage(inspectedStage, 'learn')}
                className="py-3 px-4 rounded-xl bg-[#EDE9DF] dark:bg-[#1E2723] hover:bg-[#E2DDD0] dark:hover:bg-[#27332D] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <BookOpenCheck className="w-4 h-4 text-[#2F6F4E] dark:text-[#52B788]" />
                O‘rganish ({inspectedStage.newCount > 0 ? inspectedStage.newCount : inspectedStage.cardIds.length})
              </button>

              <button
                type="button"
                onClick={() => launchStage(inspectedStage, 'test')}
                className="py-3 px-4 rounded-xl bg-[#2F6F4E] hover:bg-[#255B3F] dark:bg-[#52B788] dark:hover:bg-[#68C99B] text-white dark:text-[#0E1311] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
              >
                <GraduationCap className="w-4 h-4" />
                2-tomonlama Sinov
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
