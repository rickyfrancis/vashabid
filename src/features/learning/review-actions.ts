'use server'

import { revalidatePath } from 'next/cache'

import { reviewForSession } from './review.server'
import type { FormCardCheckResult, ReviewAnswerResult } from './review-service'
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

/**
 * Checks a form card's typed forms (#93): `{ cardId, reps, typed, wordId }`.
 * The server grades them; a wrong answer is recorded as again here, a right
 * one when the learner rates it (`answerReviewCard`, with the typed forms).
 */
export async function checkFormCard(input: unknown): Promise<FormCardCheckResult | { status: 'visitor' }> {
  try {
    const review = await reviewForSession()
    if (!review) return { status: 'visitor' }

    return await review.service.check(review.learner, input)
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
