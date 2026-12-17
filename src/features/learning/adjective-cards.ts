import { adjectivePatternKeys, askAdjectivePattern, isAdjectivePattern, suitsMostNouns, type AdjectiveQuestion, type PatternAdjective } from './adjective-patterns'
import { PATTERN_NOUNS_NEEDED } from './pattern-cards'
import type { PatternNoun } from './patterns'
import type { PatternWords, ReviewCard } from './review-types'
import type { WordId } from './types'

interface Pair {
  adjective: PatternAdjective
  noun: PatternNoun
}

/** One of the items that fit, each as likely as the other; undefined when none does. Asks of no more items than it has to. */
function pickFitting<T>(items: readonly T[], fits: (item: T) => boolean, random: () => number): T | undefined {
  const left = [...items]
  while (left.length > 0) {
    const at = Math.floor(random() * left.length)
    if (fits(left[at])) return left[at]
    left[at] = left[left.length - 1]
    left.pop()
  }
  return undefined
}

const same = (a: WordId | null | undefined, b: WordId | null | undefined) => String(a ?? '') === String(b ?? '')

/**
 * The nouns and adjectives of a vocabulary as adjective pattern cards (#95)
 * put them together: a pair Wörter lists as a collocation, or a noun with one
 * of the adjectives that suit most nouns.
 */
export class AdjectivePairs {
  private readonly adjectives: ReadonlyMap<string, PatternAdjective>
  private readonly collocations: readonly Pair[]
  private readonly nounsById: ReadonlyMap<string, PatternNoun>
  private readonly usual: readonly PatternAdjective[]

  constructor(
    private readonly nouns: readonly PatternNoun[],
    adjectives: readonly PatternAdjective[],
  ) {
    this.nounsById = new Map(nouns.map((noun) => [String(noun.wordId), noun]))
    this.adjectives = new Map(adjectives.map((adjective) => [String(adjective.wordId), adjective]))
    this.usual = adjectives.filter(suitsMostNouns)
    this.collocations = adjectives.flatMap((adjective) =>
      adjective.nounIds.flatMap((id) => {
        const noun = this.nounsById.get(String(id))
        return noun ? [{ adjective, noun }] : []
      }),
    )
  }

  /** What the pattern asks with these two words; null when they are no pair, or don't fit it. */
  ask(pattern: string, { adjectiveId, wordId }: PatternWords): { accepted: string[]; question: AdjectiveQuestion } | null {
    const noun = this.nounsById.get(String(wordId))
    const adjective = this.adjectives.get(String(adjectiveId))
    if (!noun || !adjective) return null
    if (!suitsMostNouns(adjective) && !adjective.nounIds.some((id) => same(id, wordId))) return null
    return askAdjectivePattern(pattern, noun, adjective)
  }

  /** Whether enough nouns fit the pattern, each with some adjective, for it to get a card. */
  enoughFor(pattern: string): boolean {
    const fit = new Set<PatternNoun>()
    for (const noun of this.nouns) {
      if (this.usual.some((adjective) => askAdjectivePattern(pattern, noun, adjective))) fit.add(noun)
      if (fit.size >= PATTERN_NOUNS_NEEDED) return true
    }
    for (const { adjective, noun } of this.collocations) {
      if (!fit.has(noun) && askAdjectivePattern(pattern, noun, adjective)) fit.add(noun)
      if (fit.size >= PATTERN_NOUNS_NEEDED) return true
    }
    return false
  }

  /** Whether any pair fits the pattern. */
  fits(pattern: string): boolean {
    return this.pick(pattern, () => 0, () => true) !== undefined
  }

  /**
   * The pair a card asks with next: its own until it is answered right; after
   * that, or once it is no pair any more, another at random, a collocation
   * before any other and another noun before the same; its own again only when
   * no other fits. Null when none does.
   */
  next(pattern: string, card: Pick<ReviewCard, 'adjectiveId' | 'lastRating' | 'wordId'> | null, random: () => number): null | PatternWords {
    const own = card && this.ask(pattern, card) ? { adjectiveId: card.adjectiveId, wordId: card.wordId } : null
    if (own && card && waitsWithPair(card, own)) return own
    const other = this.pick(
      pattern,
      random,
      ({ adjective, noun }) => !own || !same(noun.wordId, own.wordId) || !same(adjective.wordId, own.adjectiveId),
      own?.wordId,
    )
    return other ? { adjectiveId: other.adjective.wordId, wordId: other.noun.wordId } : own
  }

  private pick(pattern: string, random: () => number, allowed: (pair: Pair) => boolean, notNoun?: WordId): Pair | undefined {
    const fits = (pair: Pair) => allowed(pair) && askAdjectivePattern(pattern, pair.noun, pair.adjective) !== null
    const otherNoun = (noun: PatternNoun) => notNoun === undefined || !same(noun.wordId, notNoun)
    const usualWith = (noun: PatternNoun) => pickFitting(this.usual, (adjective) => fits({ adjective, noun }), random)
    const usualPair = (nouns: readonly PatternNoun[]): Pair | undefined => {
      const noun = pickFitting(nouns, (candidate) => this.usual.some((adjective) => fits({ adjective, noun: candidate })), random)
      const adjective = noun && usualWith(noun)
      return adjective && { adjective, noun }
    }
    return (
      pickFitting(this.collocations, (pair) => otherNoun(pair.noun) && fits(pair), random) ??
      pickFitting(this.collocations, fits, random) ??
      usualPair(this.nouns.filter(otherNoun)) ??
      usualPair(this.nouns)
    )
  }
}

/** Whether the card is still to be answered right with these words: its question stays as it is. */
export const waitsWithPair = (card: Pick<ReviewCard, 'adjectiveId' | 'lastRating' | 'wordId'>, words: PatternWords): boolean =>
  same(card.wordId, words.wordId) && same(card.adjectiveId, words.adjectiveId) && (card.lastRating == null || card.lastRating === 'again')

/**
 * The article pattern an adjective pattern waits for: the same case and
 * gender with the article it follows; without an article the definite one,
 * whose endings the adjective then takes (dem Wein, gutem Wein). Null for the
 * nominative, which has no article pattern.
 */
export function articlePatternBefore(pattern: string): null | string {
  const [, declension, grammaticalCase, gender] = pattern.split(':')
  if (grammaticalCase === 'nominative') return null
  return `article:${grammaticalCase}:${declension === 'mixed' ? 'indefinite' : 'definite'}:${gender}`
}

/** The adjective patterns without a card yet, in the order of introduction. */
export const missingAdjectivePatterns = (existing: readonly Pick<ReviewCard, 'pattern'>[]): string[] => {
  const has = new Set(existing.map((card) => card.pattern))
  return adjectivePatternKeys.filter((key) => !has.has(key))
}

/** Whether a card asks for an adjective's ending. */
export const asksAdjective = (card: Pick<ReviewCard, 'cardType' | 'pattern'>): boolean =>
  card.cardType === 'pattern' && isAdjectivePattern(card.pattern ?? '')
