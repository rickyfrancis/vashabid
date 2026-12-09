import type {
  ContentIndexPort,
  IndexWord,
  LearnerId,
  NewVocabularyEntry,
  ReviewStatePort,
  VocabularyEntry,
  VocabularyRepositoryPort,
  WordId,
  WordReviewState,
} from './types'

/**
 * In-memory repositories for the learning engine's tests (spec #15, seam 2),
 * with the same contract as the Payload ones.
 */
export class InMemoryVocabularyRepository implements VocabularyRepositoryPort {
  private readonly entries = new Map<string, VocabularyEntry[]>()

  private of(learnerId: LearnerId): VocabularyEntry[] {
    const key = String(learnerId)
    const list = this.entries.get(key) ?? []
    this.entries.set(key, list)
    return list
  }

  async findByLearner(learnerId: LearnerId): Promise<VocabularyEntry[]> {
    return this.of(learnerId).map((entry) => ({ ...entry }))
  }

  async findEntry(learnerId: LearnerId, wordId: WordId): Promise<VocabularyEntry | null> {
    const entry = this.of(learnerId).find((existing) => existing.wordId === wordId)
    return entry ? { ...entry } : null
  }

  async add(learnerId: LearnerId, entry: NewVocabularyEntry): Promise<void> {
    const list = this.of(learnerId)
    if (list.some((existing) => existing.wordId === entry.wordId)) {
      throw new Error(`Word ${entry.wordId} is already in the vocabulary`)
    }
    list.push({ ...entry })
  }

  async addMany(learnerId: LearnerId, entries: NewVocabularyEntry[]): Promise<number> {
    const list = this.of(learnerId)
    let added = 0
    for (const entry of entries) {
      if (list.some((existing) => existing.wordId === entry.wordId)) continue
      list.push({ ...entry })
      added += 1
    }
    return added
  }

  async markKnown(learnerId: LearnerId, wordId: WordId): Promise<void> {
    const entry = this.of(learnerId).find((existing) => existing.wordId === wordId)
    if (entry) entry.known = true
  }
}

export class InMemoryContentIndex implements ContentIndexPort {
  constructor(private readonly words: IndexWord[]) {}

  async findWords(): Promise<IndexWord[]> {
    return [...this.words].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
  }
}

export class InMemoryReviewStates implements ReviewStatePort {
  constructor(private readonly states: Record<string, WordReviewState[]> = {}) {}

  async findByLearner(learnerId: LearnerId): Promise<WordReviewState[]> {
    return this.states[String(learnerId)] ?? []
  }
}
