import type { AdjectiveQuestion } from './adjective-patterns'
import { askPattern, patternKeys, type PatternNoun, type PatternQuestion } from './patterns'
import type { NewReviewCard, ReviewCard } from './review-types'
import type { SchedulerProvider } from './scheduler'
import type { WordId } from './types'

/** A pattern is introduced once this many nouns of the vocabulary fit it. */
export const PATTERN_NOUNS_NEEDED = 3

/** What a pattern card (#94) asks in a session: its question, and the noun it asks with, for an ending (#95) the adjective too. */
export type AskedPattern = { wordId: WordId } & (
  | { adjectiveId: WordId; question: AdjectiveQuestion }
  | { adjectiveId?: undefined; question: PatternQuestion }
)

const fitting = (pattern: null | string | undefined, nouns: readonly PatternNoun[]) =>
  nouns.filter((noun) => askPattern(pattern ?? '', noun) !== null)

const pick = (nouns: readonly PatternNoun[], random: () => number): PatternNoun | undefined =>
  nouns[Math.floor(random() * nouns.length)]

/** Whether the learner has a card for every article pattern there is, so no noun need be read to look for new ones. */
export const hasEveryArticlePattern = (existing: readonly Pick<ReviewCard, 'pattern'>[]): boolean => {
  const has = new Set(existing.map((card) => card.pattern))
  return patternKeys.every((key) => has.has(key))
}

/**
 * The next new cards about article patterns: those enough nouns fit, in the order of
 * introduction, without a card yet, each with its first noun; at most `slots`.
 */
export function newPatternCards(
  nouns: readonly PatternNoun[],
  existing: readonly Pick<ReviewCard, 'pattern'>[],
  slots: number,
  scheduler: SchedulerProvider,
  random: () => number,
  now: Date,
): NewReviewCard[] {
  const has = new Set(existing.map((card) => card.pattern))
  const cards: NewReviewCard[] = []
  for (const pattern of patternKeys) {
    if (cards.length >= slots) break
    if (has.has(pattern)) continue
    const fit = fitting(pattern, nouns)
    const noun = fit.length >= PATTERN_NOUNS_NEEDED && pick(fit, random)
    if (!noun) continue
    cards.push({ cardType: 'pattern', createdAt: now, pattern, scheduling: scheduler.initialState(now), wordId: noun.wordId })
  }
  return cards
}

/** Whether any of these nouns fits the card's pattern. */
export const hasNoun = (card: Pick<ReviewCard, 'pattern'>, nouns: readonly PatternNoun[]): boolean =>
  nouns.some((noun) => askPattern(card.pattern ?? '', noun) !== null)

/** Whether the card is still to be answered right with this noun: its question stays as it is. */
export const waitsWith = (card: Pick<ReviewCard, 'lastRating' | 'wordId'>, nounId: WordId): boolean =>
  String(card.wordId) === String(nounId) && (card.lastRating == null || card.lastRating === 'again')

/**
 * The noun a pattern card asks with next: its own until it is answered right;
 * after that, or once it no longer fits, another at random, the same only
 * when no other fits. Null when none does.
 */
export function nextNoun(
  card: Pick<ReviewCard, 'lastRating' | 'pattern' | 'wordId'>,
  nouns: readonly PatternNoun[],
  random: () => number,
): null | WordId {
  const fit = fitting(card.pattern, nouns)
  const current = fit.find((noun) => String(noun.wordId) === String(card.wordId))
  if (current && waitsWith(card, current.wordId)) return current.wordId
  return (pick(fit.filter((noun) => noun !== current), random) ?? current)?.wordId ?? null
}
