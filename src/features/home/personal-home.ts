import { wordCardTypes, type ReviewCardType } from '@/features/learning/review-types'
import type { ReviewCardOptions } from '@/features/learning-options/review-card-options'
import { reviewsPerDay, streakOf, type ReviewDay } from '@/features/progress/review-days'

/** What the personal Home leads to first. */
export type ContinueAction = { count: number; kind: 'review' } | { kind: 'browse' } | { kind: 'today' }

export type PersonalHome = {
  continue: ContinueAction
  /** Null when they could not be read: Home then shows its sections without them. */
  figures: null | { due: number; last7: number; streak: number }
}

/** The card types whose due cards Home counts: those the review shows with these options. Question cards are not among them. */
export function homeCardTypes(options: Partial<ReviewCardOptions>): ReviewCardType[] {
  return [
    ...wordCardTypes,
    ...(options.collocationCards ? (['collocation'] as const) : []),
    ...(options.formCards ? (['present-forms', 'pattern'] as const) : []),
    ...(options.exam ? (['phrase', 'mistake'] as const) : []),
  ]
}

export function personalHome({ due, exam, now, reviewDays }: {
  due: null | number
  /** An account with the exam area: its first way on is its Today. */
  exam: boolean
  now: Date
  reviewDays: readonly ReviewDay[]
}): PersonalHome {
  return {
    continue: exam ? { kind: 'today' } : due ? { count: due, kind: 'review' } : { kind: 'browse' },
    figures:
      due === null
        ? null
        : {
            due,
            last7: reviewsPerDay(reviewDays, now, 7).reduce((total, { reviews }) => total + reviews, 0),
            streak: streakOf(reviewDays, now),
          },
  }
}
