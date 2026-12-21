import type { ExamPhrasePurpose } from '@/features/exam/phrases'
import type { ReviewCardRepositoryPort } from '@/features/learning/review-types'
import type { SchedulerProvider } from '@/features/learning/scheduler'
import type { Reader } from './marks'
import type { StudySource } from './source'

/** `off`: the learner has switched this kind of phrase off in the review settings. */
export type PractisePhraseOutcome = 'due' | 'error' | 'off'

/**
 * "Practise this phrase" on a study letter (#195): puts the learner's one card (#147) of a phrase the letter links into
 * today's review. A new card is made due now; one they have is brought forward. A new card is made here, not by the
 * engine's choice, so the daily limit does not stop an explicit tap; it counts as one of the day's phrase cards.
 */
export class PracticePhraseService {
  constructor(
    private readonly cardsFor: (reader: Reader) => ReviewCardRepositoryPort,
    /** The id of the published, active exam phrase with this key of the bundle, or null. */
    private readonly findPhraseId: (key: string) => Promise<null | number>,
    private readonly scheduler: SchedulerProvider,
    private readonly source: StudySource,
  ) {}

  async practise(tap: { letterKey: string; phraseKey: string }, reader: Reader, now: Date, purposesOff: readonly ExamPhrasePurpose[] = []): Promise<PractisePhraseOutcome> {
    const view = await this.source.letterView(tap.letterKey)
    if (!view || !Object.hasOwn(view.phrases, tap.phraseKey)) return 'error'
    if (purposesOff.includes(view.phrases[tap.phraseKey].purpose)) return 'off'
    const phraseId = await this.findPhraseId(tap.phraseKey)
    if (phraseId === null) return 'error'
    const cards = this.cardsFor(reader)
    await cards.addMany(reader.id, [{ cardType: 'phrase', createdAt: now, scheduling: this.scheduler.initialState(now), wordId: phraseId }])
    await cards.makePhraseCardDue(reader.id, phraseId, now)
    return 'due'
  }
}
