import type {
  LearnerId,
  MemoryHooksPort,
  OwnHook,
  StoredEditorsHook,
  StoredGenderScheme,
  StoredOwnHook,
  WordId,
} from './types'

type LearnersHook = StoredOwnHook & { learner: LearnerId }

/** The memory hooks of the service's and the review's tests, with the same contract as the Payload ones. */
export class InMemoryMemoryHooks implements MemoryHooksPort {
  private learners: LearnersHook[]

  constructor(
    private readonly stored: {
      editors?: StoredEditorsHook[]
      learners?: LearnersHook[]
      scheme?: StoredGenderScheme
      /** The words in each learner's vocabulary. */
      vocabulary?: Record<string, WordId[]>
      /** The published words, by slug. */
      words?: Record<string, WordId>
    } = {},
  ) {
    this.learners = [...(stored.learners ?? [])]
  }

  async findEditorsHooks(wordIds: readonly WordId[]): Promise<StoredEditorsHook[]> {
    return (this.stored.editors ?? []).filter((hook) => wordIds.includes(hook.word))
  }

  async findGenderScheme(): Promise<StoredGenderScheme> {
    return this.stored.scheme ?? {}
  }

  async findOwnHooks(learnerId: LearnerId, wordIds: readonly WordId[]): Promise<StoredOwnHook[]> {
    return this.learners.filter((hook) => hook.learner === learnerId && wordIds.includes(hook.word))
  }

  async findWordId(slug: string): Promise<null | WordId> {
    return this.stored.words?.[slug] ?? null
  }

  async isInVocabulary(learnerId: LearnerId, wordId: WordId): Promise<boolean> {
    return (this.stored.vocabulary?.[String(learnerId)] ?? []).includes(wordId)
  }

  async removeOwnHook(learnerId: LearnerId, wordId: WordId): Promise<void> {
    this.learners = this.learners.filter((hook) => hook.learner !== learnerId || hook.word !== wordId)
  }

  async saveOwnHook(learnerId: LearnerId, wordId: WordId, hook: OwnHook): Promise<void> {
    await this.removeOwnHook(learnerId, wordId)
    this.learners.push({ ...hook, learner: learnerId, word: wordId })
  }
}
