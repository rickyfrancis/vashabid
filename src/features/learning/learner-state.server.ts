import 'server-only'

import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { DEFAULT_DAILY_NEW_WORD_LIMIT } from '@/features/learning-options/options'
import { keepProgressSnapshot } from '@/features/progress/progress.server'
import { findBySlug } from '@/lib/payload'
import { LearningEngine, type LearnerState } from './engine'
import { PayloadContentIndex, PayloadVocabularyRepository } from './repository'
import { PayloadReviewCards } from './review-repository'

/** The learning engine acting for the signed-in learner (their own access applies). */
export function learningEngineFor(user: { id: number | string }): LearningEngine {
  return new LearningEngine({
    content: new PayloadContentIndex(),
    reviews: new PayloadReviewCards(user),
    vocabulary: new PayloadVocabularyRepository(user),
  })
}

/** The published, active word a page's slug names, as the public sees it. */
export async function findPublishedWordId(slug: string): Promise<number | null> {
  const word = await findBySlug('words', slug, { depth: 0, select: { slug: true } })
  return word ? Number(word.id) : null
}

/** The acting user Payload expects, from a session. */
export function actingUser(session: NonNullable<Awaited<ReturnType<typeof getSession>>>) {
  return { ...session.user, collection: 'users' as const }
}

/**
 * The signed-in learner's state in the learning engine, once per request;
 * null for a visitor (who sees nothing extra). Loading it keeps the day's
 * progress snapshot (#40), after the response.
 */
export const getLearnerState = cache(async (): Promise<LearnerState | null> => {
  const [session, setup] = await Promise.all([getSession(), getLearningSetup()])
  if (!session) return null

  const user = actingUser(session)
  // Taken before the state is read: the snapshot's capture time (#40).
  const capturedAt = new Date()
  const state = await learningEngineFor(user).load({
    dailyNewWordLimit: session.profile?.dailyNewWordLimit ?? DEFAULT_DAILY_NEW_WORD_LIMIT,
    id: user.id,
    kind: 'learner',
    options: setup.options,
  })
  keepProgressSnapshot(user, state, capturedAt)
  return state
})
