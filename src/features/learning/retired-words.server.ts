import 'server-only'

import { getSession } from '@/features/auth/session.server'
import { actingUser } from './learner-state.server'
import { RetiredWords } from './retired-words'
import { PayloadRetiredWords, PayloadWordLookup } from './retired-words-repository'
import { RetiredWordsService } from './retired-words-service'
import { fsrs } from './review.server'
import { PayloadCardFacts, PayloadReviewCards } from './review-repository'

/** The signed-in learner's retired-words service; null for a visitor. */
export async function retiredWordsForSession(): Promise<{
  learner: { id: number | string }
  service: RetiredWordsService
} | null> {
  const session = await getSession()
  if (!session) return null

  const user = actingUser(session)
  const retired = new RetiredWords({
    cards: new PayloadReviewCards(user),
    facts: new PayloadCardFacts(),
    retired: new PayloadRetiredWords(user),
    scheduler: await fsrs(),
    words: new PayloadWordLookup(),
  })
  return { learner: { id: user.id }, service: new RetiredWordsService(retired) }
}
