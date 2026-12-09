'use server'

import { revalidatePath } from 'next/cache'

import { reviewForSession } from './review.server'
import type { ReviewAnswerResult } from './review-service'
import type { ReviewCardView } from './review-view-model'

export type StartReviewResult =
  | { cards: ReviewCardView[]; status: 'started' }
  | { status: 'error' }
  | { status: 'visitor' }

/**
 * Starts a review session for the signed-in learner: today's new words are
 * introduced (a batch-path word enters the vocabulary), and the session's
 * cards come back. The learner comes from the session, never the request.
 */
export async function startReview(): Promise<StartReviewResult> {
  try {
    const review = await reviewForSession()
    if (!review) return { status: 'visitor' }

    const { cards } = await review.service.start(review.learner)
    // Batch-path words may have entered the vocabulary: batch progress changed.
    revalidatePath('/(frontend)/[locale]/batches', 'layout')
    return { cards, status: 'started' }
  } catch {
    return { status: 'error' }
  }
}

/** Answers one card: `{ cardId, reps, rating }`, as the card was shown. */
export async function answerReviewCard(input: unknown): Promise<ReviewAnswerResult | { status: 'visitor' }> {
  try {
    const review = await reviewForSession()
    if (!review) return { status: 'visitor' }

    return await review.service.answer(review.learner, input)
  } catch {
    return { status: 'error' }
  }
}
