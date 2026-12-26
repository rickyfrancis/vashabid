import { dayNumber, siteDay } from '@/features/exam-area/days'
import type { LearningOptions } from '@/features/learning-options/options'
import type { LearningEngine } from './engine'
import type { LearningStage, WordId } from './types'

/** Where a word page's word stands in the reader's vocabulary. */
export type VocabularyStatus = 'known' | 'learning' | 'not-in-vocabulary' | 'visitor'

/** When a word comes up next: a moment that has passed, a day of the site's time zone, or a later date. */
export type NextReview = { when: 'now' | 'today' | 'tomorrow' } | { at: string; when: 'date' }

/** What a word page says about a word in review (#226); `next` is null for a word that never comes up. */
export type ReviewStatusView =
  | { kind: 'scheduled'; next: NextReview | null; stage: LearningStage }
  | { kind: 'waiting' }

function nextReview(due: Date, now: Date): NextReview {
  if (due.getTime() <= now.getTime()) return { when: 'now' }
  const days = dayNumber(siteDay(due)) - dayNumber(siteDay(now))
  if (days === 0) return { when: 'today' }
  return days === 1 ? { when: 'tomorrow' } : { at: due.toISOString(), when: 'date' }
}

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

  /**
   * The review status of the page's word for the signed-in learner (#226);
   * null for a visitor, a word not in the vocabulary and a known word.
   */
  async reviewStatusOf(slug: string, actor: VocabularyActor | null, options: LearningOptions): Promise<null | ReviewStatusView> {
    if (!actor) return null

    const wordId = await this.findWordId(slug)
    if (wordId === null) return null

    const status = await this.engineFor(actor).reviewStatusOf({ id: actor.id, options }, wordId)
    if (status?.kind !== 'scheduled') return status
    return { kind: 'scheduled', next: status.due && nextReview(status.due, this.now()), stage: status.stage }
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
