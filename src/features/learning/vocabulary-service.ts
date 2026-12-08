import type { LearningEngine } from './engine'
import type { WordId } from './types'

/** Where a word page's word stands in the reader's vocabulary. */
export type VocabularyStatus = 'known' | 'learning' | 'not-in-vocabulary' | 'visitor'

export type AddFromPageResult =
  | { status: 'error' }
  | { status: 'known' }
  | { status: 'learning' }
  | { status: 'visitor' }

/** The signed-in learner, as the session gives them. */
export interface VocabularyActor {
  id: number | string
}

/**
 * "Add to my vocabulary" and "I know this word" on a word page: the word is
 * named by its page's slug, the learner by the session. Visitors are asked to
 * sign up; nothing is locked.
 */
export class VocabularyService {
  constructor(
    private readonly engineFor: (actor: VocabularyActor) => LearningEngine,
    private readonly findWordId: (slug: string) => Promise<WordId | null>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async addFromPage(
    input: { known: boolean; slug: string },
    actor: VocabularyActor | null,
  ): Promise<AddFromPageResult> {
    if (!actor) return { status: 'visitor' }

    const wordId = await this.findWordId(input.slug)
    if (wordId === null) return { status: 'error' }

    const engine = this.engineFor(actor)
    await engine.addWord(actor.id, wordId, { known: input.known }, this.now())
    const entry = await engine.entryOf(actor.id, wordId)
    return { status: entry?.known ? 'known' : 'learning' }
  }

  async statusOf(slug: string, actor: VocabularyActor | null): Promise<VocabularyStatus> {
    if (!actor) return 'visitor'

    const wordId = await this.findWordId(slug)
    if (wordId === null) return 'not-in-vocabulary'

    const entry = await this.engineFor(actor).entryOf(actor.id, wordId)
    if (!entry) return 'not-in-vocabulary'
    return entry.known ? 'known' : 'learning'
  }
}
