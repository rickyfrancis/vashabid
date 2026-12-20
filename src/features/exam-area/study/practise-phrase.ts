import type { ReviewCardRepositoryPort } from '@/features/learning/review-types'
import type { SchedulerProvider } from '@/features/learning/scheduler'
import type { Reader } from './marks'

export type PractisePhraseOutcome = 'due' | 'error' | 'visitor'

/**
 * "Practise this phrase" on a study letter (#195): puts the learner's one phrase card (#147) into today's review. A new
 * card is made due now; one they have is brought forward. An explicit tap is not held to the daily limit of new cards:
 * the card is made here, outside the engine's slots, so the tap may exceed it by that one card.
 */
export class PracticePhraseService {
  constructor(
    private readonly cardsFor: (reader: Reader) => ReviewCardRepositoryPort,
    /** The id of the published, active exam phrase with this German text, or null. */
    private readonly findPhraseId: (german: string) => Promise<null | number>,
    private readonly scheduler: SchedulerProvider,
  ) {}

  async practise(german: string, reader: null | Reader, now: Date): Promise<PractisePhraseOutcome> {
    if (!reader) return 'visitor'
    const phraseId = await this.findPhraseId(german)
    if (phraseId === null) return 'error'
    const cards = this.cardsFor(reader)
    await cards.addMany(reader.id, [{ cardType: 'phrase', createdAt: now, scheduling: this.scheduler.initialState(now), wordId: phraseId }])
    await cards.makePhraseCardDue(reader.id, phraseId, now)
    return 'due'
  }
}
