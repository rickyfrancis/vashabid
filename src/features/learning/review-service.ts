import { z } from 'zod'

import type { ReviewContentPort } from './review-content'
import type { ReviewEngine, ReviewPreview } from './review-engine'
import { reviewRatings } from './scheduler'
import { toReviewCardView, type ReviewCardView } from './review-view-model'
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
    const wordIds = [...new Map(session.cards.map((card) => [String(card.wordId), card.wordId])).values()]
    const words = new Map((await this.content.findWords(wordIds, learner.options)).map((word) => [String(word.id), word]))
    return {
      cards: session.cards.flatMap((card) => {
        const word = words.get(String(card.wordId))
        return word ? [toReviewCardView(card, word, session.knownUpToBatch)] : []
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
