import type { CardFactsPort, ReviewCardRepositoryPort, ReviewCardType } from './review-types'
import type { SchedulerProvider } from './scheduler'
import type { LearnerId, VocabularyEntry, WordId } from './types'

/** Who a word is: its import key (lemma and part of speech), its headword and its page. */
export interface WordIdentity {
  headword: string
  id: WordId
  lemma: string
  slug: string
  wordType: string
}

/** Words as the retired-words notice needs them, whatever their lifecycle status. */
export interface WordLookupPort {
  /** The words with these ids, archived ones included. */
  findWords(ids: readonly WordId[]): Promise<WordIdentity[]>
  /** The active, published words with one of these lemmas. */
  findActiveByLemma(lemmas: readonly string[]): Promise<WordIdentity[]>
}

/** Moving a retired word's review cards to its successor. */
export interface RetiredWordMove {
  /** The card types the successor can have; a card of another type stays with the retired word. */
  cardTypes: readonly ReviewCardType[]
  from: WordId
  to: WordId
}

/**
 * A learner's retired words. Removing and moving change only a retired entry
 * of that learner, and never touch the review log.
 */
export interface RetiredWordsRepositoryPort {
  /** The learner's retired vocabulary entries. */
  findRetired(learnerId: LearnerId): Promise<VocabularyEntry[]>
  /**
   * Deletes the learner's entry for the word if it is retired; the word's
   * cards and review log stay. Resolves to whether an entry was removed.
   */
  removeRetired(learnerId: LearnerId, wordId: WordId): Promise<boolean>
}

/** A retired word in the learner's vocabulary, with the word it became where that can be told. */
export interface RetiredWord {
  successor: WordIdentity | null
  word: WordIdentity
}

/**
 * The successor of a retired word (spec #15): the active word with the same
 * lemma and another part of speech, when there is exactly one; none or
 * several → none can be told.
 */
export function successorOf(word: WordIdentity, active: readonly WordIdentity[]): WordIdentity | null {
  const candidates = active.filter(
    (other) =>
      String(other.id) !== String(word.id) && other.lemma === word.lemma && other.wordType !== word.wordType,
  )
  return candidates.length === 1 ? candidates[0] : null
}

/**
 * Retired words (#41): a word a later Wörter import archived stays in the
 * learner's vocabulary, marked retired, with its review cards and review
 * log. Its cards no longer come up; the learner can remove it, or move its
 * cards to its successor. The successor is computed when asked, from the
 * words as they are now, so it is never stale.
 */
export class RetiredWords {
  constructor(
    private readonly ports: {
      cards: ReviewCardRepositoryPort
      facts: CardFactsPort
      retired: RetiredWordsRepositoryPort
      scheduler: SchedulerProvider
      words: WordLookupPort
    },
  ) {}

  /** The learner's retired words, by headword, each with its successor (or none). */
  async list(learnerId: LearnerId): Promise<RetiredWord[]> {
    const entries = await this.ports.retired.findRetired(learnerId)
    if (entries.length === 0) return []

    const words = await this.ports.words.findWords(entries.map((entry) => entry.wordId))
    const active = await this.ports.words.findActiveByLemma([...new Set(words.map((word) => word.lemma))])
    return words
      .map((word) => ({ successor: successorOf(word, active), word }))
      .sort((a, b) => a.word.headword.localeCompare(b.word.headword, 'de'))
  }

  /**
   * Removes a retired word: it leaves the vocabulary, so its cards no longer
   * come up or count. The cards stay with the word, so every review log entry
   * still points at its card (the log is append-only). A word that is not
   * (or no longer) a retired word of this learner is left alone, so a double
   * submit removes it once.
   */
  async remove(learnerId: LearnerId, wordId: WordId): Promise<'not-retired' | 'removed'> {
    return (await this.ports.retired.removeRetired(learnerId, wordId)) ? 'removed' : 'not-retired'
  }
}
