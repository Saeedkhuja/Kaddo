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
  if (days <= 0) return '< 1 daq';
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `${hours} soat`;
  }
  const rounded = Math.round(days);
  if (rounded < 30) return `${rounded} kun`;
  if (rounded < 365) {
    const months = Math.round(rounded / 30);
    return `${months} oy`;
  }
  const years = (rounded / 365).toFixed(1).replace(/\.0$/, '');
  return `${years} yil`;
}

/**
 * Computes next SM-2 scheduling state for a given rating (1..4).
 * 1 — Qayta (< 1 daq, session ichida 2 ta kartadan keyin yana chiqadi)
 * 2 — Qiyin (12 soat / interval * 1.2)
 * 3 — Yaxshi (1 kun -> 3 kun -> interval * easeFactor)
 * 4 — Oson (4 kun -> interval * easeFactor * 1.3 + 1)
 */
export function calculateSm2(card: Card, rating: ReviewRating): Sm2Preview {
  const currentEase = card.easeFactor || 2.5;
  const currentInterval = card.interval || 0;
  const currentReps = card.repetitions || 0;

  if (rating === 1) {
    return {
      intervalDays: 0,
      label: '< 1 daq',
      easeFactor: Math.max(1.3, Number((currentEase - 0.2).toFixed(2))),
      repetitions: 0,
      status: 'learning',
    };
  }

  if (rating === 2) {
    const nextInterval =
      currentReps === 0 || currentInterval < 1
        ? 0.5
        : Math.max(1, Math.round(currentInterval * 1.2));
    const nextEase = Math.max(1.3, Number((currentEase - 0.15).toFixed(2)));
    const nextReps = Math.max(1, currentReps);
    return {
      intervalDays: nextInterval,
      label: formatIntervalUz(nextInterval),
      easeFactor: nextEase,
      repetitions: nextReps,
      status: nextInterval >= 7 ? 'mastered' : 'learning',
    };
  }

  if (rating === 3) {
    let nextInterval: number;
    if (currentReps === 0) {
      nextInterval = 1;
    } else if (currentReps === 1) {
      nextInterval = 3;
    } else {
      nextInterval = Math.max(4, Math.round(currentInterval * currentEase));
    }
    const nextReps = currentReps + 1;
    return {
      intervalDays: nextInterval,
      label: formatIntervalUz(nextInterval),
      easeFactor: Number(currentEase.toFixed(2)),
      repetitions: nextReps,
      status: nextInterval >= 7 ? 'mastered' : 'learning',
    };
  }

  // rating === 4 (Oson)
  let nextInterval: number;
  if (currentReps === 0) {
    nextInterval = 4;
  } else {
    nextInterval = Math.max(5, Math.round(currentInterval * currentEase * 1.3 + 1));
  }
  const nextEase = Number((currentEase + 0.15).toFixed(2));
  const nextReps = currentReps + 1;

  return {
    intervalDays: nextInterval,
    label: formatIntervalUz(nextInterval),
    easeFactor: nextEase,
    repetitions: nextReps,
    status: nextInterval >= 4 ? 'mastered' : 'learning',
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

export function isCardDue(card: Card, now = Date.now()): boolean {
  if (card.status === 'new') return true;
  const dueTime = new Date(card.nextReview).getTime();
  return Number.isNaN(dueTime) || dueTime <= now;
}
