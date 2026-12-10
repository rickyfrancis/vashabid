import { completeCardSets } from './card-sets'
import { LearningEngine, type LearnerState } from './engine'
import { cardTypesFor } from './review-cards'
import type {
  CardFactsPort,
  NewReviewCard,
  ReviewCard,
  ReviewCardId,
  ReviewCardRepositoryPort,
} from './review-types'
import type { ReviewRating, SchedulerProvider, SchedulerState } from './scheduler'
import type { ContentIndexPort, LearnerContext, VocabularyRepositoryPort, WordId } from './types'

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** The batches wholly in the vocabulary: those before the current batch, or every batch once none is left. */
function knownUpToBatch(state: LearnerState): number {
  const current = state.currentBatch()
  return current === null ? Infinity : current - 1
}

/**
 * One review session: the cards to go through, due cards first, then new
 * cards; and up to which batch the learner knows every word (for the meaning
 * cards' examples).
 */
export interface ReviewSession {
  cards: ReviewCard[]
  knownUpToBatch: number
}

/** What waits before a session starts: cards due now, and today's new words not yet introduced. */
export interface ReviewPreview {
  dueCards: number
  newWords: number
}

/**
 * Review (spec #15): introduces today's new words, gives each its review
 * cards, and schedules each answer with the scheduler provider. Content and
 * learner state come through the ports, like the learning engine's.
 */
export type AnswerOutcome =
  | { scheduling: SchedulerState; status: 'answered' }
  | { status: 'already-answered' }
  | { status: 'not-found' }

/**
 * An answer as the review screen sends it: the card, how many reviews it had
 * when shown, the word it was shown for, and the rating.
 */
export interface Answer {
  cardId: ReviewCardId
  rating: ReviewRating
  reps: number
  wordId: WordId
}

export class ReviewEngine {
  private readonly learning: LearningEngine

  constructor(
    private readonly ports: {
      cards: ReviewCardRepositoryPort
      content: ContentIndexPort
      facts: CardFactsPort
      scheduler: SchedulerProvider
      vocabulary: VocabularyRepositoryPort
    },
  ) {
    this.learning = new LearningEngine({
      content: ports.content,
      reviews: ports.cards,
      vocabulary: ports.vocabulary,
    })
  }

  /**
   * Starts a session: today's new words (under the daily new-word limit) not
   * yet in review are introduced. A batch-path word enters the vocabulary
   * (added how: batch path), and every introduced word gets its cards. Then
   * the cards due by now: those already reviewed first, by due time; then the
   * new ones, in the order they were made. Cards of known, retired or hidden
   * words don't come up. A word whose cards come up and lacks a card type it
   * should have gets it, new.
   */
  async start(learner: Learner, now: Date): Promise<ReviewSession> {
    const before = await this.learning.load(learner)
    const introducing = before
      .todaysNewWords(now)
      .filter(({ word }) => !before.hasReviewCards(word.id))

    if (introducing.length > 0) {
      const fromBatchPath = introducing.filter(
        ({ source, word }) => source === 'batch-path' && before.entryOf(word.id) === null,
      )
      if (fromBatchPath.length > 0) {
        await this.ports.vocabulary.addMany(
          learner.id,
          fromBatchPath.map(({ word }) => ({
            addedAt: now,
            addedHow: 'batch-path' as const,
            known: false,
            retired: false,
            wordId: word.id,
          })),
        )
      }

      const facts = await this.ports.facts.findCardFacts(introducing.map(({ word }) => word.id))
      const factsOf = new Map(facts.map((fact) => [String(fact.wordId), fact]))
      const cards: NewReviewCard[] = introducing.flatMap(({ word }) => {
        const fact = factsOf.get(String(word.id))
        const types = fact ? cardTypesFor(fact) : (['meaning'] as const)
        return types.map((cardType) => ({
          cardType,
          createdAt: now,
          scheduling: this.ports.scheduler.initialState(now),
          wordId: word.id,
        }))
      })
      await this.ports.cards.addMany(learner.id, cards)
    }

    const state = introducing.length > 0 ? await this.learning.load(learner) : before
    const findDue = async () =>
      (await this.ports.cards.findDue(learner.id, now)).filter((card) => state.comesUpForReview(card.wordId))
    let due = await findDue()
    // A word whose cards come up gets every card type it lacks (#41: a word
    // back after a move, or a successor whose cards were not all made).
    const dueWords = [...new Map(due.map((card) => [String(card.wordId), card.wordId])).values()]
    if ((await completeCardSets(this.ports, learner.id, dueWords, now)) > 0) due = await findDue()
    return {
      cards: [
        ...due.filter((card) => card.scheduling.reps > 0),
        ...due.filter((card) => card.scheduling.reps === 0),
      ],
      knownUpToBatch: knownUpToBatch(state),
    }
  }

  /** What a session started now would bring, without introducing anything. */
  async preview(learner: Learner, now: Date): Promise<ReviewPreview> {
    const state = await this.learning.load(learner)
    const due = await this.ports.cards.findDue(learner.id, now)
    return {
      dueCards: due.filter((card) => state.comesUpForReview(card.wordId)).length,
      newWords: state.todaysNewWords(now).filter(({ word }) => !state.hasReviewCards(word.id)).length,
    }
  }

  /**
   * Answers a card: the scheduler gives its next state, and the card's new
   * state and its review log entry are written together. An answer to a card
   * no longer in the state it was shown in (a double submit, or a second tab)
   * changes nothing and is reported as already answered. A card that moved to
   * another word since it was shown, or whose word no longer comes up, is not
   * found.
   */
  async answer(learner: Learner, answer: Answer, now: Date): Promise<AnswerOutcome> {
    const learnerId = learner.id
    const card = await this.ports.cards.findCard(learnerId, answer.cardId)
    if (!card) return { status: 'not-found' }
    // The card moved to another word since it was shown (#41), or its word no
    // longer comes up (removed, retired, known, hidden): the answer is not for
    // this card as it is now, so it is not logged.
    if (String(card.wordId) !== String(answer.wordId)) return { status: 'not-found' }
    if (!(await this.learning.comesUpForReview(learner, card.wordId))) return { status: 'not-found' }
    if (card.scheduling.reps !== answer.reps) return { status: 'already-answered' }

    const after = this.ports.scheduler.next(card.scheduling, answer.rating, now)
    const recorded = await this.ports.cards.recordAnswer(learnerId, {
      after,
      before: card.scheduling,
      cardId: card.id,
      rating: answer.rating,
      reviewedAt: now,
      wordId: card.wordId,
    })
    return recorded === 'recorded' ? { scheduling: after, status: 'answered' } : { status: 'already-answered' }
  }
}
