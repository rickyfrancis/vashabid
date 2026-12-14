import { z } from 'zod'

import { hidesExample } from '@/features/learning-options/hidden-words'

import { cardPairs, pairKey, type CollocationPairsPort } from './collocation-cards'
import type { ReviewContentPort } from './review-content'
import { chooseSentences, type SharedSentencesPort } from './shared-sentences'
import type { ReviewEngine, ReviewPreview, ReviewSession } from './review-engine'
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
  /** With shared-sentence cards on (#88): the example the card showed, or null for none chosen. */
  example: z.union([z.number().int().positive(), z.string().min(1), z.null()]).optional(),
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
    private readonly options: { collocations?: CollocationPairsPort; sentences?: SharedSentencesPort } = {},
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
    const sentences = session.sentences && this.options.sentences
    const pairIds = sentences ? [...new Set([...wordIds.map(Number), ...session.sentences!.learning])] : wordIds
    const pairs = new Map(
      ((pairCards.length > 0 || sentences) && this.options.collocations
        ? cardPairs(await this.options.collocations.findPairs(pairIds))
        : []
      ).map((pair) => [pairKey(pair.wordId, pair.partnerId), pair]),
    )
    const chosen = await this.chooseSentences(learner, session, new Set(pairs.keys()))
    return {
      cards: session.cards.flatMap((card) => {
        const word = words.get(String(card.wordId))
        if (!word) return []
        const sentence = chosen?.get(card.id)
        if (sentence === 'left-out') return []
        if (card.cardType !== 'collocation') return [toReviewCardView(card, word, session.knownUpToBatch, sentence)]
        // A collocation card shows while both words are published and active and #25 still pairs them.
        const partner = words.get(String(card.partnerId))
        const pair = pairs.get(pairKey(card.wordId, card.partnerId ?? ''))
        return partner && pair ? [toCollocationCardView(card, word, partner, pair)] : []
      }),
    }
  }

  /**
   * With shared-sentence cards on (#88): the sentence each meaning card
   * shows, read in one query for the whole session, or the sibling rule
   * leaving it out. Undefined with the option off.
   */
  private async chooseSentences(learner: Learner, session: ReviewSession, linkedPairs: ReadonlySet<string>) {
    if (!session.sentences || !this.options.sentences) return undefined
    const meaningCards = session.cards.filter((card) => card.cardType === 'meaning')
    const cardWordIds = [...new Map(meaningCards.map((card) => [String(card.wordId), card.wordId])).values()]
    // The examples shown today and each card's last, for their text: a sentence is its text.
    const shownIds = [
      ...new Set([
        ...session.sentences.shownToday.map((entry) => entry.example),
        ...meaningCards.flatMap((card) => (card.lastExample == null ? [] : [card.lastExample])),
      ]),
    ]
    const { sentences, shown, words } =
      cardWordIds.length > 0
        ? await this.options.sentences.findSentences(cardWordIds, session.sentences.vocabulary, shownIds)
        : { sentences: [], shown: [], words: [] }
    // A sentence with a word the learner hides is not shown, as with the usual examples.
    const wordsById = new Map(words.map((word) => [Number(word.id), word]))
    const visible = sentences.filter(
      (sentence) =>
        !hidesExample(
          sentence.tokenLinks.flatMap((token) => wordsById.get(Number(token.word)) ?? []),
          learner.options,
        ),
    )
    return chooseSentences(meaningCards, visible, words, session.sentences, linkedPairs, shown)
  }

  async answer(learner: Learner, input: unknown): Promise<ReviewAnswerResult> {
    const parsed = answerSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' }
    // The example names the sentence shown only with shared-sentence cards on.
    const { example, ...answer } = parsed.data
    const shown = learner.review?.sharedSentenceCards && example !== undefined ? { example } : {}

    const outcome = await this.engine.answer(learner, { ...answer, ...shown }, this.now())
    return { status: outcome.status }
  }
}
