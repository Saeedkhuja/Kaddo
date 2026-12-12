import type { Card, CardStatus, ReviewRating } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Sm2Preview {
  intervalDays: number;
  label: string;
  easeFactor: number;
  repetitions: number;
  status: CardStatus;
}

/**
 * Formats interval in days into concise Uzbek duration text.
 */
export function formatIntervalUz(days: number): string {
  if (days <= 0) return 'Bugun';
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `${hours} soat`;
  }
  const rounded = Math.round(days);
  if (rounded < 30) return `${rounded} kun`;
  if (rounded < 365) {
    const months = Math.max(1, Math.round(rounded / 30));
    return `${months} oy`;
  }
  const years = (rounded / 365).toFixed(1).replace(/\.0$/, '');
  return `${years} yil`;
}

/**
 * Computes gentler SRS scheduling tailored for Japanese Kanji:
 * 1 — Qayta: resets repetitions, keeps due today ('Bugun') so missed cards stay prioritized
 * 3 — Yaxshi: 3 kun -> 5 kun -> 8 kun -> 13 kun -> 21 kun ... (shorter steps for retention)
 * 4 — Oson: 7 kun -> 12 kun -> 21 kun -> 36 kun ... (moderate jumps, capped cleanly)
 * (Rating 2 remains handled cleanly if passed from legacy code.)
 */
export function calculateSm2(card: Card, rating: ReviewRating): Sm2Preview {
  const currentEase = Math.min(2.2, Math.max(1.3, card.easeFactor || 1.8));
  const currentInterval = card.interval || 0;
  const currentReps = card.repetitions || 0;

  if (rating === 1) {
    return {
      intervalDays: 0,
      label: 'Bugun',
      easeFactor: Math.max(1.3, Number((currentEase - 0.15).toFixed(2))),
      repetitions: 0,
      status: 'learning',
    };
  }

  if (rating === 2) {
    const nextInterval =
      currentReps === 0 || currentInterval < 1
        ? 1
        : Math.max(2, Math.round(currentInterval * 1.35));
    const nextEase = Math.max(1.3, Number((currentEase - 0.1).toFixed(2)));
    const nextReps = Math.max(1, currentReps);
    return {
      intervalDays: nextInterval,
      label: formatIntervalUz(nextInterval),
      easeFactor: nextEase,
      repetitions: nextReps,
      status: nextInterval >= 14 ? 'mastered' : 'learning',
    };
  }

  if (rating === 3) {
    // Yaxshi: 3 kun -> 5 kun -> ~1.55x gentler curve (max 60 kun step)
    let nextInterval: number;
    if (currentReps === 0) {
      nextInterval = 3;
    } else if (currentReps === 1) {
      nextInterval = 5;
    } else {
      const factor = Math.min(1.65, Math.max(1.45, currentEase * 0.85));
      nextInterval = Math.min(60, Math.max(currentInterval + 2, Math.round(currentInterval * factor)));
    }
    const nextReps = currentReps + 1;
    return {
      intervalDays: nextInterval,
      label: formatIntervalUz(nextInterval),
      easeFactor: Number(Math.min(2.2, currentEase).toFixed(2)),
      repetitions: nextReps,
      status: nextInterval >= 14 ? 'mastered' : 'learning',
    };
  }

  // rating === 4 (Oson): 7 kun -> 12 kun -> ~1.75x gentler curve (max 90 kun step)
  let nextInterval: number;
  if (currentReps === 0) {
    nextInterval = 7;
  } else if (currentReps === 1) {
    nextInterval = 12;
  } else {
    nextInterval = Math.min(90, Math.max(currentInterval + 4, Math.round(currentInterval * 1.75)));
  }
  const nextEase = Math.min(2.2, Number((currentEase + 0.1).toFixed(2)));
  const nextReps = currentReps + 1;

  return {
    intervalDays: nextInterval,
    label: formatIntervalUz(nextInterval),
    easeFactor: nextEase,
    repetitions: nextReps,
    status: nextInterval >= 14 ? 'mastered' : 'learning',
  };
}

/**
 * Applies SM-2 preview onto a Card object, returning an updated copy.
 */
export function applySm2Review(card: Card, rating: ReviewRating, now = new Date()): Card {
  const result = calculateSm2(card, rating);
  const nowIso = now.toISOString();
  const nextReviewDate =
    result.intervalDays <= 0
      ? nowIso
      : new Date(now.getTime() + result.intervalDays * DAY_MS).toISOString();

  return {
    ...card,
    interval: result.intervalDays,
    easeFactor: result.easeFactor,
    repetitions: result.repetitions,
    lapses: rating === 1 ? (card.lapses || 0) + 1 : card.lapses || 0,
    status: result.status,
    nextReview: nextReviewDate,
    lastReviewed: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Promotes a 'new' card after Flipcard study.
 */
export function markCardLearned(card: Card, now = new Date()): Card {
  if (card.status !== 'new') return card;
  const nowIso = now.toISOString();
  return {
    ...card,
    status: 'learning',
    nextReview: nowIso,
    updatedAt: nowIso,
  };
}

export function isCardDue(card: Card, now = Date.now()): boolean {
  if (card.status === 'new') return true;
  const dueTime = new Date(card.nextReview).getTime();
  return Number.isNaN(dueTime) || dueTime <= now;
}

/**
 * Returns true when a card counts as learned in deck progress tracking.
 * New cards or lapsed cards awaiting re-test do not count until passed.
 */
export function isCardLearnedForProgress(card: Card): boolean {
  if (card.status === 'new') return false;
  if (card.status === 'mastered') return true;
  if (card.repetitions >= 1) return true;
  // Flipcard 'Yodladim' (lastReviewed === null) counts as learned, whereas 'Qayta' reset does not
  return card.lastReviewed === null;
}
