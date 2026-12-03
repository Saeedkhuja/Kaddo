import { isCardDue } from './sm2';
import { getTodayDateString } from './storage';
import { Card, SkillStage, XpProgressState } from '../types';

export const STAGE_CARD_SIZE = 6;

export interface ZenLevel {
  level: number;
  titleJa: string;
  titleUz: string;
  kanji: string;
  minXp: number;
}

export const ZEN_LEVELS: ZenLevel[] = [
  { level: 1, titleJa: 'Shoshinsha', titleUz: 'Boshlovchi', kanji: '初', minXp: 0 },
  { level: 2, titleJa: 'Tane', titleUz: 'Urug‘', kanji: '種', minXp: 120 },
  { level: 3, titleJa: 'Take', titleUz: 'Bambuk', kanji: '竹', minXp: 320 },
  { level: 4, titleJa: 'Kaze', titleUz: 'Sokin shamol', kanji: '風', minXp: 650 },
  { level: 5, titleJa: 'Mizu', titleUz: 'Tiniq suv', kanji: '水', minXp: 1100 },
  { level: 6, titleJa: 'Tsuki', titleUz: 'Oy nuri', kanji: '月', minXp: 1750 },
  { level: 7, titleJa: 'Kintsugi', titleUz: 'Oltin usta', kanji: '金', minXp: 2600 },
  { level: 8, titleJa: 'Sensei', titleUz: 'Zen Ustoz', kanji: '道', minXp: 3800 },
];

export interface LevelProgressInfo {
  current: ZenLevel;
  next: ZenLevel | null;
  xpIntoLevel: number;
  xpNeededForNext: number;
  pct: number;
}

export function getLevelInfo(totalXp: number): LevelProgressInfo {
  let current = ZEN_LEVELS[0];
  let next: ZenLevel | null = ZEN_LEVELS[1];
  for (let i = 0; i < ZEN_LEVELS.length; i++) {
    if (totalXp >= ZEN_LEVELS[i].minXp) {
      current = ZEN_LEVELS[i];
      next = ZEN_LEVELS[i + 1] ?? null;
    }
  }
  if (!next) {
    return {
      current,
      next: null,
      xpIntoLevel: totalXp - current.minXp,
      xpNeededForNext: 0,
      pct: 100,
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const into = Math.max(0, totalXp - current.minXp);
  return {
    current,
    next,
    xpIntoLevel: into,
    xpNeededForNext: Math.max(0, next.minXp - totalXp),
    pct: Math.min(100, Math.round((into / span) * 100)),
  };
}

export interface DailyQuest {
  id: string;
  title: string;
  desc: string;
  current: number;
  target: number;
  rewardXp: number;
  completed: boolean;
}

export function getDailyQuests(
  progress: XpProgressState,
  todayReviews: number
): DailyQuest[] {
  const today = getTodayDateString();
  const isToday = progress.lastActivityDate === today;
  const learnedToday = isToday ? progress.learnedToday : 0;
  const comboToday = isToday ? progress.bestComboToday : 0;

  return [
    {
      id: 'quest_reviews',
      title: 'Tonggi intizom',
      desc: 'Bugun 10 ta so‘zni sinovdan o‘tkazing',
      current: Math.min(10, todayReviews),
      target: 10,
      rewardXp: 35,
      completed: todayReviews >= 10,
    },
    {
      id: 'quest_learn',
      title: 'Yangi nihollar',
      desc: '5 ta yangi so‘z bilan tanishing',
      current: Math.min(5, learnedToday),
      target: 5,
      rewardXp: 40,
      completed: learnedToday >= 5,
    },
    {
      id: 'quest_combo',
      title: 'Oltin oqim',
      desc: 'Testda ketma-ket 4 ta to‘g‘ri javob (4x Combo)',
      current: Math.min(4, comboToday),
      target: 4,
      rewardXp: 50,
      completed: comboToday >= 4,
    },
  ];
}

export interface BadgeDef {
  id: string;
  title: string;
  desc: string;
  kanji: string;
  xpReward: number;
  check: (ctx: {
    cards: Card[];
    streakCount: number;
    progress: XpProgressState;
  }) => boolean;
}

export const BADGE_DEFINITIONS: BadgeDef[] = [
  {
    id: 'first_sprout',
    title: 'Ilk nihol',
    desc: 'Birinchi yaponcha so‘zni o‘rgandingiz',
    kanji: '芽',
    xpReward: 25,
    check: ({ cards, progress }) =>
      progress.lessonsCompleted >= 1 || cards.some((c) => c.status !== 'new'),
  },
  {
    id: 'stage_clear',
    title: 'Birinchi darvoza',
    desc: 'Skill Path bosqichini to‘liq yakunladingiz',
    kanji: '門',
    xpReward: 40,
    check: ({ progress }) =>
      progress.completedStageKeys.length >= 1 || progress.lessonsCompleted >= 1,
  },
  {
    id: 'combo_5',
    title: 'Oqim ustasi',
    desc: 'Sinovda 5x Combo seriyasiga erishdingiz',
    kanji: '流',
    xpReward: 40,
    check: ({ progress }) => progress.bestComboAllTime >= 5,
  },
  {
    id: 'combo_10',
    title: 'Chaqmoq diqqat',
    desc: 'Sinovda 10x Combo seriyasini qayd etdingiz',
    kanji: '閃',
    xpReward: 80,
    check: ({ progress }) => progress.bestComboAllTime >= 10,
  },
  {
    id: 'kanji_brush',
    title: 'Zen xattoti',
    desc: 'Kanji chizish taxtasida 5 marta mashq qildingiz',
    kanji: '筆',
    xpReward: 35,
    check: ({ progress }) => progress.sketchPractices >= 5,
  },
  {
    id: 'streak_3',
    title: 'Uch kunlik sabr',
    desc: '3 kun uzluksiz mashg‘ulot olib bordingiz',
    kanji: '忍',
    xpReward: 50,
    check: ({ streakCount }) => streakCount >= 3,
  },
  {
    id: 'streak_7',
    title: 'Haftalik Zen',
    desc: '7 kunlik uzluksiz mashg‘ulot seriyasi',
    kanji: '禅',
    xpReward: 120,
    check: ({ streakCount }) => streakCount >= 7,
  },
  {
    id: 'mastered_10',
    title: 'Tosh bog‘boni',
    desc: '10 ta so‘zni uzoq muddatli xotiraga (14+ kun) o‘tkazdingiz',
    kanji: '石',
    xpReward: 70,
    check: ({ cards }) =>
      cards.filter((c) => c.status === 'mastered' || c.interval >= 14).length >= 10,
  },
  {
    id: 'mastered_50',
    title: 'Bambuk qo‘riqchisi',
    desc: '50 ta so‘zni uzoq muddatli xotiraga muhrladingiz',
    kanji: '森',
    xpReward: 200,
    check: ({ cards }) =>
      cards.filter((c) => c.status === 'mastered' || c.interval >= 14).length >= 50,
  },
  {
    id: 'xp_1000',
    title: 'Ming qadam',
    desc: 'Jami 1,000 XP to‘pladingiz',
    kanji: '千',
    xpReward: 100,
    check: ({ progress }) => progress.totalXp >= 1000,
  },
];

const LESSON_TITLES = [
  'Ilk nafas',
  'Sokin toshlar',
  'Bambuk soyasi',
  'Tonggi shabada',
  'Tiniq irmoq',
  'Qadimiy yozuv',
  'Oy yo‘lagi',
  'Kintsugi nuri',
  'Ustoz sabog‘i',
];

const CHECKPOINT_TITLES = [
  'Bog‘ darvozasi sinovi',
  'Irmoq ko‘prigi sinovi',
  'Zen ustaxonasi sinovi',
  'Cho‘qqi imtihoni',
];

/**
 * Builds deterministic Skill Path stages for a deck.
 * Sorts cards oldest-first so adding new words extends the end of the path without shifting completed stages.
 */
export function buildDeckStages(
  allCards: Card[],
  deckName: string,
  progress: XpProgressState
): SkillStage[] {
  const deckCards = allCards
    .filter((c) => (c.deck || 'Umumiy') === deckName)
    .sort((a, b) => {
      const ta = new Date(a.createdAt).getTime() || 0;
      const tb = new Date(b.createdAt).getTime() || 0;
      return ta - tb || a.id.localeCompare(b.id);
    });

  if (deckCards.length === 0) return [];

  const now = Date.now();
  const completedSet = new Set(progress.completedStageKeys);
  const rawStages: Array<{
    key: string;
    order: number;
    title: string;
    kind: 'lesson' | 'checkpoint';
    cards: Card[];
  }> = [];

  let order = 1;
  let lessonIndex = 0;
  let checkpointIndex = 0;
  let blockBuffer: Card[] = [];

  for (let i = 0; i < deckCards.length; i += STAGE_CARD_SIZE) {
    const chunk = deckCards.slice(i, i + STAGE_CARD_SIZE);
    const titleSuffix = LESSON_TITLES[lessonIndex % LESSON_TITLES.length];
    rawStages.push({
      key: `${deckName}::lesson::${lessonIndex}`,
      order: order++,
      title: `${lessonIndex + 1}-bosqich • ${titleSuffix}`,
      kind: 'lesson',
      cards: chunk,
    });
    lessonIndex += 1;
    blockBuffer.push(...chunk);

    const isBlockEnd = lessonIndex % 3 === 0;
    const isVeryLastWithEnoughCards =
      i + STAGE_CARD_SIZE >= deckCards.length && lessonIndex >= 2 && blockBuffer.length >= 6;

    if (isBlockEnd || isVeryLastWithEnoughCards) {
      const cpCards = blockBuffer.slice(-10);
      const cpTitle = CHECKPOINT_TITLES[checkpointIndex % CHECKPOINT_TITLES.length];
      rawStages.push({
        key: `${deckName}::checkpoint::${checkpointIndex}`,
        order: order++,
        title: cpTitle,
        kind: 'checkpoint',
        cards: cpCards,
      });
      checkpointIndex += 1;
      blockBuffer = [];
    }
  }

  let prevCompleted = true;

  return rawStages.map((raw, idx) => {
    const newCount = raw.cards.filter((c) => c.status === 'new').length;
    const dueCount = raw.cards.filter((c) => isCardDue(c, now)).length;
    const masteredCount = raw.cards.filter(
      (c) => c.status === 'mastered' || c.interval >= 14
    ).length;
    const reviewedCount = raw.cards.filter((c) => c.repetitions >= 1).length;
    const learnedCount = raw.cards.filter((c) => c.status !== 'new').length;
    const total = raw.cards.length;

    const explicitlyCompleted = completedSet.has(raw.key);
    const implicitlyCompleted =
      raw.kind === 'lesson'
        ? learnedCount === total && total > 0
        : reviewedCount === total && total > 0;
    const isCompleted = explicitlyCompleted || implicitlyCompleted;

    let stars: 0 | 1 | 2 | 3 = 0;
    if (isCompleted) {
      if (masteredCount === total || reviewedCount >= Math.ceil(total * 0.85)) {
        stars = 3;
      } else if (reviewedCount >= Math.ceil(total * 0.4)) {
        stars = 2;
      } else {
        stars = 1;
      }
    }

    const hasExistingActivity = raw.cards.some((c) => c.status !== 'new');
    const isUnlocked =
      progress.freePathMode || idx === 0 || prevCompleted || hasExistingActivity;

    prevCompleted = isCompleted;

    return {
      key: raw.key,
      deck: deckName,
      order: raw.order,
      title: raw.title,
      kind: raw.kind,
      cardIds: raw.cards.map((c) => c.id),
      newCount,
      dueCount,
      masteredCount,
      isUnlocked,
      isCompleted,
      stars,
    };
  });
}

export interface ProgressMutationInput {
  xpGain?: number;
  learnedDelta?: number;
  comboAchieved?: number;
  completedStageKey?: string;
  lessonCompleted?: boolean;
  sketchUsed?: boolean;
}

export interface ProgressMutationResult {
  nextProgress: XpProgressState;
  newlyClaimedQuests: DailyQuest[];
  newlyUnlockedBadges: BadgeDef[];
  totalXpAdded: number;
}

export function applyProgressUpdate(
  prev: XpProgressState,
  input: ProgressMutationInput,
  context: {
    cards: Card[];
    streakCount: number;
    todayReviews: number;
  }
): ProgressMutationResult {
  const today = getTodayDateString();
  const sameDay = prev.lastActivityDate === today;

  let next: XpProgressState = {
    ...prev,
    lastActivityDate: today,
    dailyXp: sameDay ? prev.dailyXp : 0,
    learnedToday: sameDay ? prev.learnedToday : 0,
    bestComboToday: sameDay ? prev.bestComboToday : 0,
  };

  let totalXpAdded = Math.max(0, input.xpGain || 0);
  next.totalXp += totalXpAdded;
  next.dailyXp += totalXpAdded;

  if (input.learnedDelta && input.learnedDelta > 0) {
    next.learnedToday += input.learnedDelta;
  }

  if (input.comboAchieved && input.comboAchieved > 0) {
    next.bestComboToday = Math.max(next.bestComboToday, input.comboAchieved);
    next.bestComboAllTime = Math.max(next.bestComboAllTime, input.comboAchieved);
  }

  if (input.lessonCompleted) {
    next.lessonsCompleted += 1;
  }

  if (input.sketchUsed) {
    next.sketchPractices += 1;
  }

  if (input.completedStageKey && !next.completedStageKeys.includes(input.completedStageKey)) {
    next.completedStageKeys = [...next.completedStageKeys, input.completedStageKey];
  }

  // Auto-claim completed daily quests once per day
  const quests = getDailyQuests(next, context.todayReviews);
  const newlyClaimedQuests: DailyQuest[] = [];
  const claimedSet = new Set(next.claimedQuestKeys);
  for (const q of quests) {
    const claimKey = `${today}:${q.id}`;
    if (q.completed && !claimedSet.has(claimKey)) {
      claimedSet.add(claimKey);
      newlyClaimedQuests.push(q);
      next.totalXp += q.rewardXp;
      next.dailyXp += q.rewardXp;
      totalXpAdded += q.rewardXp;
    }
  }
  if (newlyClaimedQuests.length > 0) {
    // Keep only recent 30 claim keys so storage stays compact
    next.claimedQuestKeys = Array.from(claimedSet).slice(-30);
  }

  // Evaluate achievements
  const badgeSet = new Set(next.unlockedBadges);
  const newlyUnlockedBadges: BadgeDef[] = [];
  for (const badge of BADGE_DEFINITIONS) {
    if (!badgeSet.has(badge.id) && badge.check({ cards: context.cards, streakCount: context.streakCount, progress: next })) {
      badgeSet.add(badge.id);
      newlyUnlockedBadges.push(badge);
      next.totalXp += badge.xpReward;
      next.dailyXp += badge.xpReward;
      totalXpAdded += badge.xpReward;
    }
  }
  if (newlyUnlockedBadges.length > 0) {
    next.unlockedBadges = Array.from(badgeSet);
  }

  return {
    nextProgress: next,
    newlyClaimedQuests,
    newlyUnlockedBadges,
    totalXpAdded,
  };
}
