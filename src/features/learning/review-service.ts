import { z } from 'zod'

import { cardPairs, pairKey, type CollocationPairsPort } from './collocation-cards'
import type { ReviewContentPort } from './review-content'
import type { ReviewEngine, ReviewPreview } from './review-engine'
import { reviewRatings } from './scheduler'
import { toCollocationCardView, toReviewCardView, type ReviewCardView } from './review-view-model'
import type { LearnerContext } from './types'

type Learner = Extract<LearnerContext, { kind: 'learner' }>

export type ReviewAnswerResult = { status: 'already-answered' | 'answered' | 'error' | 'not-found' }

const answerSchema = z.object({
  cardId: z.union([z.number().int().positive(), z.string().min(1)]),
  rating: z.enum(reviewRatings),
  reps: z.number().int().min(0),
  wordId: z.union([z.number().int().positive(), z.string().min(1)]),
})

/**
 * The review screen's service: a session's cards as the screen shows them,
 * a preview before it starts, and answers. The learner comes from the
 * session, never from the screen.
 */
export class ReviewService {
  constructor(
    private readonly engine: ReviewEngine,
    private readonly content: ReviewContentPort,
    private readonly now: () => Date = () => new Date(),
    /** #88's review card options: the pairs collocation cards show. */
    private readonly options: { collocations?: CollocationPairsPort } = {},
  ) {}

  preview(learner: Learner): Promise<ReviewPreview> {
    return this.engine.preview(learner, this.now())
  }

  /**
   * Starts a session (introducing today's new words) and shows its cards. A
   * card whose word is no longer published and active is left out.
   */
  async start(learner: Learner): Promise<{ cards: ReviewCardView[] }> {
    const session = await this.engine.start(learner, this.now())
    const pairCards = session.cards.filter((card) => card.cardType === 'collocation')
    const wordIds = [
      ...new Map(
        [...session.cards.map((card) => card.wordId), ...pairCards.flatMap((card) => card.partnerId ?? [])].map(
          (id) => [String(id), id],
        ),
      ).values(),
    ]
    const words = new Map((await this.content.findWords(wordIds, learner.options)).map((word) => [String(word.id), word]))
    const pairs = new Map(
      (pairCards.length > 0 && this.options.collocations
        ? cardPairs(await this.options.collocations.findPairs(wordIds))
        : []
      ).map((pair) => [pairKey(pair.wordId, pair.partnerId), pair]),
    )
    return {
      cards: session.cards.flatMap((card) => {
        const word = words.get(String(card.wordId))
        if (!word) return []
        if (card.cardType !== 'collocation') return [toReviewCardView(card, word, session.knownUpToBatch)]
        // A collocation card shows while both words are published and active and #25 still pairs them.
        const partner = words.get(String(card.partnerId))
        const pair = pairs.get(pairKey(card.wordId, card.partnerId ?? ''))
        return partner && pair ? [toCollocationCardView(card, word, partner, pair)] : []
      }),
    }
  }

  async answer(learner: Learner, input: unknown): Promise<ReviewAnswerResult> {
    const parsed = answerSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' }

    const outcome = await this.engine.answer(learner, parsed.data, this.now())
    return { status: outcome.status }
  }
}
