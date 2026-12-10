import type { InMemoryReviewCards, InMemoryVocabularyRepository } from './in-memory'
import type { RetiredWordMove, RetiredWordsRepositoryPort, WordIdentity, WordLookupPort } from './retired-words'
import type { LearnerId, VocabularyEntry, WordId } from './types'

/** The words of the retired-words tests, each active or archived. */
export class InMemoryWordLookup implements WordLookupPort {
  constructor(private readonly words: (WordIdentity & { active: boolean })[]) {}

  private static identity({ headword, id, lemma, slug, wordType }: WordIdentity & { active: boolean }): WordIdentity {
    return { headword, id, lemma, slug, wordType }
  }

  async findWords(ids: readonly (number | string)[]): Promise<WordIdentity[]> {
    const wanted = new Set(ids.map(String))
    return this.words.filter((word) => wanted.has(String(word.id))).map(InMemoryWordLookup.identity)
  }

  async findActiveByLemma(lemmas: readonly string[]): Promise<WordIdentity[]> {
    return this.words
      .filter((word) => word.active && lemmas.includes(word.lemma))
      .map(InMemoryWordLookup.identity)
  }
}

/** The retired-words repository of the engine's tests, over the in-memory vocabulary and review cards. */
export class InMemoryRetiredWords implements RetiredWordsRepositoryPort {
  constructor(
    private readonly vocabulary: InMemoryVocabularyRepository,
    private readonly cards: InMemoryReviewCards,
  ) {}

  async findRetired(learnerId: LearnerId): Promise<VocabularyEntry[]> {
    return (await this.vocabulary.findByLearner(learnerId)).filter((entry) => entry.retired)
  }

  async removeRetired(learnerId: LearnerId, wordId: WordId): Promise<boolean> {
    return this.vocabulary.removeWhere(learnerId, wordId, (entry) => entry.retired)
  }

  async moveToSuccessor(learnerId: LearnerId, { cardTypes, from, to }: RetiredWordMove): Promise<boolean> {
    const retired = await this.vocabulary.findEntry(learnerId, from)
    if (!retired?.retired) return false

    if (!(await this.vocabulary.findEntry(learnerId, to))) {
      await this.vocabulary.add(learnerId, { ...retired, retired: false, wordId: to })
    }
    this.cards.repoint(learnerId, from, to, cardTypes)
    this.vocabulary.removeWhere(learnerId, from, (entry) => entry.retired)
    return true
  }
}
