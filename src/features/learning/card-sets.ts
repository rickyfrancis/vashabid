import { cardTypesFor } from './review-cards'
import type { CardFactsPort, NewReviewCard, ReviewCardRepositoryPort, ReviewCardType } from './review-types'
import type { SchedulerProvider } from './scheduler'
import type { LearnerId, WordId } from './types'

/**
 * Gives each of these words (in review) every card type it should have and
 * lacks, new (#41). Idempotent: a card the learner has is never made again,
 * and the unique learner + word + card type index skips one made meanwhile.
 * A word's card set can lack a type after a move (the successor's other
 * types, or a word that comes back with only the cards that stayed behind),
 * or when a write after a move failed. Resolves to how many cards were made.
 */
export async function completeCardSets(
  ports: { cards: ReviewCardRepositoryPort; facts: CardFactsPort; scheduler: SchedulerProvider },
  learnerId: LearnerId,
  wordIds: readonly WordId[],
  now: Date,
): Promise<number> {
  if (wordIds.length === 0) return 0

  const [existing, facts] = await Promise.all([
    ports.cards.findCardTypes(learnerId, wordIds),
    ports.facts.findCardFacts(wordIds),
  ])
  const has = new Set(existing.map(({ cardType, wordId }) => `${wordId}|${cardType}`))
  const factsOf = new Map(facts.map((fact) => [String(fact.wordId), fact]))
  const missing: NewReviewCard[] = wordIds.flatMap((wordId) => {
    const fact = factsOf.get(String(wordId))
    const types: ReviewCardType[] = fact ? cardTypesFor(fact) : ['meaning']
    return types
      .filter((cardType) => !has.has(`${wordId}|${cardType}`))
      .map((cardType) => ({ cardType, createdAt: now, scheduling: ports.scheduler.initialState(now), wordId }))
  })
  if (missing.length === 0) return 0
  return ports.cards.addMany(learnerId, missing)
}
