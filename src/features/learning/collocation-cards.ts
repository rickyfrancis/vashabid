import type { GrammaticalCase } from '@/features/words/forms'
import type { GappedWord, NewReviewCard, ReviewCard } from './review-types'
import type { SchedulerProvider } from './scheduler'
import type { WordId } from './types'

/**
 * A word pair as #25 imports it (#88): one of a word's collocations (with a
 * partner that is a list word), or one of its fixed prepositions (with the
 * preposition's list word). `wordId` is the word the row belongs to.
 */
export interface CollocationPair {
  /** How many sentences the two words occur in together (Wörter's measure); the pairs' order. */
  count: number | null
  /**
   * The collocation's example; a fixed preposition's too. `words`: the import
   * keys of the list words in it, as the import linked them, so "hide vulgar
   * and offensive words" can hide it as the word page does.
   */
  example: { english: null | string; german: string; words?: string[] } | null
  /** The preposition's case, when there is one. */
  grammaticalCase: GrammaticalCase | null
  kind: 'collocation' | 'fixed-preposition'
  partnerId: WordId
  partnerWordType: string
  /** The collocation's pattern (verb-object …); null for a fixed preposition. */
  pattern: null | string
  /** The pattern text #25 imports: a collocation's phrase (mit der Angst tun), a fixed preposition's display (die Angst vor + Dat). */
  phrase: null | string
  /** Wörter's association score, the next measure of strength. */
  score: number | null
  wordId: WordId
  wordType: string
}

/** Which import keys are words "hide vulgar and offensive words" hides (the word page's `HiddenWordRepository`). */
export interface HiddenWordsPort {
  findHiddenImportKeys(importKeys: string[]): Promise<string[]>
}

/** The pairs #25 imports among a set of words. */
export interface CollocationPairsPort {
  /** Every pair, strong collocations and fixed prepositions, whose two words are both among `wordIds`. */
  findPairs(wordIds: readonly WordId[]): Promise<CollocationPair[]>
}

/** A pair as a collocation card holds it: the lower id is the card's word, the other its partner. */
export interface CardPair {
  gapped: GappedWord
  partnerId: WordId
  /** The imported row the card shows. */
  source: CollocationPair
  wordId: WordId
}

const order = (id: WordId) => Number(id)

/** One key per pair, whichever word's row it came from. */
export function pairKey(a: WordId, b: WordId): string {
  return order(a) <= order(b) ? `${a}|${b}` : `${b}|${a}`
}

/**
 * The word a collocation card gaps: the preposition when one of the two is a
 * preposition (Angst ___ → vor), else the verb (eine Entscheidung ___ →
 * treffen), else the adjective, else the row's partner.
 */
function gappedOf(pair: CollocationPair): 'row-partner' | 'row-word' {
  for (const wordType of ['preposition', 'verb', 'adjective']) {
    if (pair.partnerWordType === wordType) return 'row-partner'
    if (pair.wordType === wordType) return 'row-word'
  }
  return 'row-partner'
}

const strength = (a: CollocationPair, b: CollocationPair) =>
  (b.count ?? -1) - (a.count ?? -1) || (b.score ?? -1) - (a.score ?? -1)

/**
 * The pairs as cards: one per pair (the stronger row when both words list
 * it), ordered by strength as Wörter measured it (sentences together, then
 * the association score), then by the pair's ids. A word paired with itself
 * is left out.
 */
export function cardPairs(pairs: readonly CollocationPair[]): CardPair[] {
  const chosen = new Map<string, CollocationPair>()
  for (const pair of [...pairs].sort(strength)) {
    if (String(pair.wordId) === String(pair.partnerId)) continue
    const key = pairKey(pair.wordId, pair.partnerId)
    if (!chosen.has(key)) chosen.set(key, pair)
  }
  return [...chosen.values()]
    .sort((a, b) => strength(a, b) || pairKey(a.wordId, a.partnerId).localeCompare(pairKey(b.wordId, b.partnerId)))
    .map((source) => {
      const rowWordFirst = order(source.wordId) <= order(source.partnerId)
      const [wordId, partnerId] = rowWordFirst ? [source.wordId, source.partnerId] : [source.partnerId, source.wordId]
      const gappedRowWord = gappedOf(source) === 'row-word'
      return { gapped: gappedRowWord === rowWordFirst ? 'word' : 'partner', partnerId, source, wordId }
    })
}

const DAY = 24 * 60 * 60 * 1000

/** The start of `now`'s UTC day. */
export function utcDayStart(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
}

/** How many of these collocation cards were made on `now`'s UTC day. */
export function madeToday(cards: readonly Pick<ReviewCard, 'createdAt'>[], now: Date): number {
  const start = utcDayStart(now)
  return cards.filter((card) => card.createdAt.getTime() >= start && card.createdAt.getTime() < start + DAY).length
}

/** The next new collocation cards: pairs without a card yet, strongest first, at most `slots`. */
export function newCollocationCards(
  pairs: readonly CardPair[],
  existing: readonly Pick<ReviewCard, 'partnerId' | 'wordId'>[],
  slots: number,
  scheduler: SchedulerProvider,
  now: Date,
): NewReviewCard[] {
  if (slots <= 0) return []
  const has = new Set(existing.map((card) => pairKey(card.wordId, card.partnerId ?? '')))
  return pairs
    .filter((pair) => !has.has(pairKey(pair.wordId, pair.partnerId)))
    .slice(0, slots)
    .map((pair) => ({
      cardType: 'collocation' as const,
      createdAt: now,
      gapped: pair.gapped,
      partnerId: pair.partnerId,
      scheduling: scheduler.initialState(now),
      wordId: pair.wordId,
    }))
}
