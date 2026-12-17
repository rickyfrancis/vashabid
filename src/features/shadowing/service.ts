import type { ActingLearner } from '@/features/learning/repository'
import { sentenceIdentity } from '@/features/learning/shared-sentences'
import type { LearningOptions } from '@/features/learning-options/options'
import { utcDay, type Day } from '@/features/progress/review-days'
import { chooseSentences, parseSentenceRef, refOf, type Shadower } from './choice'
import { shadowingRatings, type ShadowingRating } from './ratings'
import type { KeepOutcome, ShadowedSentencesPort, ShadowingSentences, ShadowingSentencesPort } from './types'

/** Chooses the sentences of shadowing sessions and keeps what learners have shadowed (#87). */
export class ShadowingService {
  constructor(
    private readonly sentences: ShadowingSentencesPort,
    private readonly shadowedBy: (learner: ActingLearner) => ShadowedSentencesPort,
  ) {}

  /** The sentences of a session, or the ones after those already `seen`. */
  async sentencesFor(
    shadower: Shadower,
    { asked, hideVulgarAndOffensiveWords, seen }: Pick<LearningOptions, 'hideVulgarAndOffensiveWords'> & { asked?: string; seen?: readonly string[] },
  ): Promise<ShadowingSentences> {
    const [recorded, hiddenWords] = await Promise.all([
      this.sentences.findRecorded(),
      hideVulgarAndOffensiveWords ? this.sentences.findHiddenWords() : new Set<number>(),
    ])
    const chosen = chooseSentences(recorded, shadower, { asked, hiddenWords, seen })
    const refs = chosen.sentences.map(refOf)
    const found = new Map((await this.sentences.findByRefs(refs)).map((sentence) => [sentence.ref, sentence]))
    return { more: chosen.more, sentences: refs.flatMap((ref) => found.get(ref) ?? []) }
  }

  lastShadowedBy(learner: ActingLearner): Promise<Map<string, Day>> {
    return this.shadowedBy(learner).findLastDays(learner.id)
  }

  /**
   * Keeps that the learner shadowed a sentence today, with their rating if
   * they gave one. The learner comes from the session and the day from the
   * server's clock; the sentence must be one a session can have.
   */
  async keep(input: { rating: unknown; ref: unknown }, learner: ActingLearner | null, now: Date): Promise<KeepOutcome> {
    if (!learner) return 'visitor'
    const named = parseSentenceRef(input.ref)
    if (!named || (input.rating !== null && !isRating(input.rating))) return 'error'
    const [sentence] = await this.sentences.findByRefs([refOf(named)])
    if (!sentence) return 'error'

    const shadowed = { day: utcDay(now), sentence: sentenceIdentity(sentence.germanSentence) }
    await this.shadowedBy(learner).save(learner.id, shadowed, input.rating)
    return 'kept'
  }
}

const isRating = (value: unknown): value is ShadowingRating => (shadowingRatings as readonly unknown[]).includes(value)
