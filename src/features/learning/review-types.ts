import type { ReviewRating, SchedulerState } from './scheduler'
import type { LearnerId, ReviewStatePort, WordId } from './types'

export type ReviewCardId = number | string

/**
 * What a review card asks (spec #15): a word's meaning (German → English);
 * a noun's gender and plural; a strong, irregular or mixed verb's principal
 * parts.
 */
export const reviewCardTypes = ['meaning', 'gender-and-plural', 'principal-parts'] as const
export type ReviewCardType = (typeof reviewCardTypes)[number]

/** One review card of a learner: a word, what it asks and its scheduling state. */
export interface ReviewCard {
  cardType: ReviewCardType
  /** When the card was made; a word's first card is when the word was introduced into review. */
  createdAt: Date
  id: ReviewCardId
  scheduling: SchedulerState
  wordId: WordId
}

export type NewReviewCard = Omit<ReviewCard, 'id'>

/** An answer, with the card's scheduling state before and after it: one review log entry. */
export interface RecordedAnswer {
  after: SchedulerState
  before: SchedulerState
  cardId: ReviewCardId
  rating: ReviewRating
  reviewedAt: Date
  /** The word the card was shown for: nothing is written if the card is on another word by now (#41). */
  wordId: WordId
}

export type ReviewLogEntry = RecordedAnswer

/**
 * A learner's review cards. As a `ReviewStatePort` it gives each word's
 * review state (introduced at its first card, the lowest stability of its
 * cards).
 */
export interface ReviewCardRepositoryPort extends ReviewStatePort {
  /** The learner's cards due by `now`, by due time, then in the order they were made. */
  findDue(learnerId: LearnerId, now: Date): Promise<ReviewCard[]>
  findCard(learnerId: LearnerId, cardId: ReviewCardId): Promise<ReviewCard | null>
  /** The card types the learner has for each of these words (#41: complete card sets). */
  findCardTypes(learnerId: LearnerId, wordIds: readonly WordId[]): Promise<{ cardType: ReviewCardType; wordId: WordId }[]>
  /** Makes cards; a card the learner already has for that word and type is skipped. Resolves to how many were made. */
  addMany(learnerId: LearnerId, cards: NewReviewCard[]): Promise<number>
  /**
   * Writes the card's new state and its review log entry together, only if
   * the card is still in the `before` state (counted by its reviews) and
   * still on the answer's word; else nothing is written and it resolves to
   * `already-recorded`.
   */
  recordAnswer(learnerId: LearnerId, answer: RecordedAnswer): Promise<'already-recorded' | 'recorded'>
}

/** What decides a word's card types. */
export interface CardFacts {
  gender: 'das' | 'der' | 'die' | null
  irregular: boolean
  partizip2: string | null
  plural: string | null
  pluralOnly: boolean
  praeteritum: string | null
  singularOnly: boolean
  verbType: 'mixed' | 'regular' | 'strong' | null
  wordId: WordId
  wordType: string
}

export interface CardFactsPort {
  findCardFacts(wordIds: readonly WordId[]): Promise<CardFacts[]>
}
