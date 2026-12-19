// src/features/home/personal-home.ts
import { reviewsPerDay, streakOf, type ReviewDay } from '@/features/progress/review-days';
import type { ReviewPreview } from '@/features/learning/review-engine';

/** What the learner should do next on the personal home screen. */
export type ContinueAction =
  | { kind: 'review'; count: number }
  | { kind: 'new'; count: number }
  | { kind: 'browse'; count: number };

/** Snapshot of today's workload shown on the personal home screen. */
export type TodaySummary = {
  due: number;
  new: number;
  done: boolean;
};

/** Review activity summary (last 7 days total and current streak). */
export type ActivitySummary = {
  last7: number;
  streak: number;
};

/** Full payload rendered by the personal home screen. */
export type PersonalHome = {
  continue: ContinueAction;
  today: TodaySummary;
  activity: ActivitySummary;
};

export type PersonalHomeInput = {
  preview: ReviewPreview | null;
  reviewDays: readonly ReviewDay[];
  now: Date;
};

/**
 * Builds the personal home summary: what to continue with, today's workload,
 * and recent review activity.
 */
export function personalHome(input: {
  preview: ReviewPreview | null;
  reviewDays: readonly ReviewDay[];
  now: Date;
}): PersonalHome {
  const { preview, reviewDays, now } = input;

  const due = preview?.dueCards ?? 0;
  const newCount = preview
    ? preview.newWords +
      (preview.newCollocationCards ?? 0) +
      (preview.newFormCards ?? 0) +
      (preview.newPhraseCards ?? 0)
    : 0;

  const today: TodaySummary = {
    due,
    new: newCount,
    done: preview !== null && due + newCount === 0,
  };

  let continueAction: ContinueAction;
  if (due > 0) {
    continueAction = { kind: 'review', count: due };
  } else if (newCount > 0) {
    continueAction = { kind: 'new', count: newCount };
  } else {
    continueAction = { kind: 'browse', count: 0 };
  }

  const last7 = reviewsPerDay(reviewDays, now, 7).reduce(
    (total, entry) => total + entry.reviews,
    0,
  );

  return {
    continue: continueAction,
    today,
    activity: { last7, streak: streakOf(reviewDays, now) },
  };
}
