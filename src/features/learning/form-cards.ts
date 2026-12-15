import type { NewReviewCard, ReviewCard } from './review-types'
import type { SchedulerProvider } from './scheduler'
import type { WordId } from './types'

/**
 * What a present-forms card asks (#93): the du and the er/sie/es form of a
 * verb Wörter gives a present change (fahren → du fährst, er fährt). Each is
 * every form that is right, the usual one first (wächst / wachst).
 */
export interface PresentForms {
  /** In the card's order: du, er/sie/es. */
  accepted: [du: string[], erSieEs: string[]]
  wordId: WordId
}

/** The present forms Wörter gives a present change. */
export interface PresentFormsPort {
  /** Those of these words that are verbs with a present change and both its forms; the others are left out. */
  findPresentForms(wordIds: readonly WordId[]): Promise<PresentForms[]>
}

/** The next new present-forms cards: the verbs with a present change among `wordIds`, in that order, without a card yet; at most `slots`. */
export function newPresentFormsCards(
  wordIds: readonly WordId[],
  verbs: readonly PresentForms[],
  existing: readonly Pick<ReviewCard, 'wordId'>[],
  slots: number,
  scheduler: SchedulerProvider,
  now: Date,
): NewReviewCard[] {
  const asked = new Set(verbs.map((verb) => String(verb.wordId)))
  const has = new Set(existing.map((card) => String(card.wordId)))
  return wordIds
    .filter((wordId) => asked.has(String(wordId)) && !has.has(String(wordId)))
    .slice(0, Math.max(0, slots))
    .map((wordId) => ({
      cardType: 'present-forms' as const,
      createdAt: now,
      scheduling: scheduler.initialState(now),
      wordId,
    }))
}
