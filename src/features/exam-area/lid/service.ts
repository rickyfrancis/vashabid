import 'server-only'

import type { Payload } from 'payload'

import { isFederalState, lidAnswers, STATE_TOPIC, type LidAnswer, type LidTopic } from '@/features/exam/lid'
import { fsrs } from '@/features/learning/fsrs-scheduler'
import type { SessionUser } from '@/features/auth/types'
import { PayloadReviewCards } from '@/features/learning/review-repository'
import type { ReviewCard } from '@/features/learning/review-types'
import { reviewRatings, type ReviewRating } from '@/features/learning/scheduler'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { siteDay, startOfSiteDay } from '../days'
import { isDay } from '../profile-input'
import { PayloadExamProfiles, type LidSettings } from '../profile-repository'
import { PayloadLidCatalogue, type QuestionKey } from './catalogue-repository'
import { newQuestions } from './rules'
import type { CheckedQuestion, QuestionView } from './types'

/** The signed-in learner, as the review cards' access rules read them. */
export type LidLearner = Pick<SessionUser, 'accountStatus' | 'id' | 'role'>

/** A question card as the page shows it: the question without its key, and how often it was answered. */
export interface QuestionCardView {
  card: number
  question: QuestionView
  /** Answers so far: "I know this" is offered only on the first. */
  reps: number
}

/** How many questions a quiz round asks. */
export const QUIZ_ROUND = 10

/** A card stops being "learning" once FSRS remembers it this long, as a known word's cards (`GLOSSARY.md`, "Known word"). */
const KNOWN_STABILITY_DAYS = 21

const isAnswer = (value: unknown): value is LidAnswer => (lidAnswers as readonly unknown[]).includes(value)
const isId = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31

const checked = (key: QuestionKey, given: LidAnswer | null): CheckedQuestion => ({ explanation: key.explanation, given, isRight: given === key.answer, right: key.answer })

/**
 * The test "Leben in Deutschland" (#152) for one signed-in learner: the catalogue as question cards in the FSRS scheduler,
 * quizzes by topic, and settings. Only the general questions and those of the learner's state are ever shown or checked,
 * and the right option only once an answer is given. Everything the browser sends is checked here.
 */
export class LidService {
  private readonly cardStore: PayloadReviewCards

  constructor(
    private readonly learner: LidLearner,
    private readonly catalogue: PayloadLidCatalogue,
    private readonly profiles: PayloadExamProfiles,
    payload: () => Promise<Payload>,
  ) {
    this.cardStore = new PayloadReviewCards({ ...learner, collection: 'users' } as LidLearner, payload)
  }

  settings(): Promise<LidSettings> {
    return this.profiles.findLid()
  }

  /** Keeps the test's date and the state; false where one of them is no date or no state. */
  async saveSettings({ date, state }: { date: unknown; state: unknown }): Promise<boolean> {
    if ((date !== null && !isDay(date)) || (state !== null && !isFederalState(state))) return false
    await this.profiles.saveLid({ date, state })
    return true
  }

  private async state() {
    return (await this.profiles.findLid()).state
  }

  /** The learner's question cards whose question is still asked, by question. */
  private async ownCards(): Promise<ReviewCard[]> {
    return this.cardStore.findQuestionCards(this.learner.id)
  }

  /**
   * Today's cards: first today's new ones are made, then what is due by now and not known comes, by due time, each with
   * its question as it is asked.
   */
  async cards(now: Date): Promise<{ cards: QuestionCardView[] }> {
    const state = await this.state()
    const questions = await this.catalogue.list(state)
    const scheduler = await fsrs()
    const before = await this.ownCards()
    const fresh = newQuestions(questions, before.map(({ createdAt, wordId }) => ({ createdAt, question: Number(wordId) })), startOfSiteDay(siteDay(now)))
    if (fresh.length > 0) {
      await this.cardStore.addMany(
        this.learner.id,
        fresh.map(({ id }) => ({ cardType: 'question' as const, createdAt: now, scheduling: scheduler.initialState(now), wordId: id })),
      )
    }
    const due = (fresh.length > 0 ? await this.ownCards() : before)
      .filter((card) => !card.known && card.scheduling.due <= now)
      .sort((a, b) => a.scheduling.due.getTime() - b.scheduling.due.getTime() || Number(a.id) - Number(b.id))
    const views = new Map((await this.catalogue.views(due.map(({ wordId }) => Number(wordId)), state)).map((view) => [view.id, view]))
    return {
      cards: due.flatMap((card) => {
        const question = views.get(Number(card.wordId))
        return question ? [{ card: Number(card.id), question, reps: card.scheduling.reps }] : []
      }),
    }
  }

  /** One of the learner's cards whose question is still asked, with that question's key. */
  private async cardWithKey(cardId: unknown): Promise<{ card: ReviewCard; key: QuestionKey } | null> {
    if (!isId(cardId)) return null
    const card = await this.cardStore.findCard(this.learner.id, cardId)
    if (!card || card.cardType !== 'question') return null
    const key = (await this.catalogue.keys([Number(card.wordId)], await this.state())).get(Number(card.wordId))
    return key ? { card, key } : null
  }

  /** Checks an answer to a card, keeping nothing: the right option and the explanation. */
  async checkCard(cardId: unknown, given: unknown): Promise<CheckedQuestion | null> {
    if (!isAnswer(given)) return null
    const found = await this.cardWithKey(cardId)
    return found && checked(found.key, given)
  }

  /**
   * Keeps an answer to a card that was in the state `reps` says. A wrong answer counts as again, whatever the page says;
   * "I know this" (`known`) is only for a right answer at the first time, and keeps the card from coming up again.
   */
  async rateCard(cardId: unknown, given: unknown, rating: unknown, reps: unknown, now: Date): Promise<'already-recorded' | 'recorded' | 'refused'> {
    if (!isAnswer(given) || !(rating === 'known' || reviewRatings.includes(rating as ReviewRating)) || !Number.isSafeInteger(reps)) return 'refused'
    const found = await this.cardWithKey(cardId)
    if (!found) return 'refused'
    const { card, key } = found
    if (card.known) return 'already-recorded'
    if (card.scheduling.reps !== reps) return 'already-recorded'
    const isRight = given === key.answer
    if (rating === 'known' && (!isRight || card.scheduling.reps > 0)) return 'refused'
    const said: ReviewRating = !isRight ? 'again' : rating === 'known' ? 'easy' : (rating as ReviewRating)
    const scheduler = await fsrs()
    return this.cardStore.recordAnswer(this.learner.id, {
      after: scheduler.next(card.scheduling, said, now),
      before: card.scheduling,
      cardId: card.id,
      ...(rating === 'known' ? { known: true as const } : {}),
      rating: said,
      reviewedAt: now,
      subject: 'question',
      wordId: card.wordId,
    })
  }

  /** A round of a topic's quiz: up to ten of its questions in a random order, without the key. The state's need a state. */
  async quiz(topic: LidTopic, random: () => number): Promise<QuestionView[]> {
    const state = await this.state()
    if (topic === STATE_TOPIC && !state) return []
    const ids = (await this.catalogue.list(state)).filter((question) => question.topic === topic).map(({ id }) => id)
    for (let index = ids.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1))
      ;[ids[index], ids[other]] = [ids[other], ids[index]]
    }
    const chosen = ids.slice(0, QUIZ_ROUND)
    const views = new Map((await this.catalogue.views(chosen, state)).map((view) => [view.id, view]))
    return chosen.flatMap((id) => views.get(id) ?? [])
  }

  /** Checks an answer to a question the learner is asked, keeping nothing (a quiz); null for anything else. */
  async checkQuestion(questionId: unknown, given: unknown): Promise<CheckedQuestion | null> {
    if (!isId(questionId) || !isAnswer(given)) return null
    const key = (await this.catalogue.keys([questionId], await this.state())).get(questionId)
    return key ? checked(key, given) : null
  }

  /** The picture of a question the learner is asked. */
  async picture(questionId: number): Promise<{ bytes: Buffer; type: string } | null> {
    return this.catalogue.picture(questionId, await this.state())
  }

  /**
   * How far the learner is: the questions asked of them, and how many of those they know: said "I know this" of, or
   * remember for three weeks.
   */
  async readiness(_now: Date): Promise<{ known: number; questions: number }> {
    const [questions, cards] = await Promise.all([this.catalogue.list(await this.state()), this.ownCards()])
    const asked = new Set(questions.map(({ id }) => id))
    const known = cards.filter((card) => asked.has(Number(card.wordId)) && (card.known || card.scheduling.stability >= KNOWN_STABILITY_DAYS)).length
    return { known, questions: questions.length }
  }
}

export const lidServiceFor = (learner: LidLearner, payload: () => Promise<Payload> = getPayloadClient): LidService =>
  new LidService(learner, new PayloadLidCatalogue(payload), new PayloadExamProfiles(learner, payload), payload)
