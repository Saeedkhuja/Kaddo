import { Card, CardStatus, ReviewRating } from '../types';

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
  if (days <= 0) return 'Tayyor';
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
 * Computes next SM-2 long-term scheduling state for a given rating (1..4).
 * No infinite <1 min loop in the middle of a session:
 * 1 — Bilmadim (Resets reps, schedules for 12 soat / ertaga, moves cleanly forward)
 * 2 — Qiyin (1 kun -> interval * 1.4)
 * 3 — Yaxshi (1 kun -> 3 kun -> 7+ kun -> uzoq muddatli SM-2)
 * 4 — Oson (4 kun -> 10+ kun -> uzoq muddatli SM-2)
 */
export function calculateSm2(card: Card, rating: ReviewRating): Sm2Preview {
  const currentEase = card.easeFactor || 2.5;
  const currentInterval = card.interval || 0;
  const currentReps = card.repetitions || 0;

  if (rating === 1) {
    return {
      intervalDays: 0.5,
      label: '12 soat',
      easeFactor: Math.max(1.3, Number((currentEase - 0.2).toFixed(2))),
      repetitions: 0,
      status: 'learning',
    };
  }

  if (rating === 2) {
    const nextInterval =
      currentReps === 0 || currentInterval < 1
        ? 1
        : Math.max(2, Math.round(currentInterval * 1.4));
    const nextEase = Math.max(1.3, Number((currentEase - 0.15).toFixed(2)));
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
    let nextInterval: number;
    if (currentReps === 0) {
      nextInterval = 1;
    } else if (currentReps === 1) {
      nextInterval = 3;
    } else if (currentReps === 2) {
      nextInterval = Math.max(7, Math.round(currentInterval * currentEase));
    } else {
      nextInterval = Math.max(10, Math.round(currentInterval * currentEase));
    }
    const nextReps = currentReps + 1;
    return {
      intervalDays: nextInterval,
      label: formatIntervalUz(nextInterval),
      easeFactor: Number(currentEase.toFixed(2)),
      repetitions: nextReps,
      status: nextInterval >= 14 ? 'mastered' : 'learning',
    };
  }

  // rating === 4 (Oson)
  let nextInterval: number;
  if (currentReps === 0) {
    nextInterval = 4;
  } else if (currentReps === 1) {
    nextInterval = 10;
  } else {
    nextInterval = Math.max(14, Math.round(currentInterval * currentEase * 1.3 + 1));
  }
  const nextEase = Number((currentEase + 0.15).toFixed(2));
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
  const nextReviewDate = new Date(now.getTime() + result.intervalDays * DAY_MS).toISOString();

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
 * Promotes a 'new' card after the O'rganish (Learn) phase so it is ready for Testing.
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
