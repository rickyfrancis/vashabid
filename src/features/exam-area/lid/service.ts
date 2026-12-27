import 'server-only'

import type { Payload } from 'payload'

import { isFederalState, lidAnswers, lidTest, STATE_TOPIC, type LidAnswer, type LidTopic } from '@/features/exam/lid'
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
import { type Changes, endedByTime, type GivenAnswers, isOver, msLeft } from '../item-tasks/rules'
import type { SavedAnswers } from '../item-tasks/types'
import { chooseTestQuestions, newQuestions, scoreOf } from './rules'
import type { Rehearsal } from '../rehearsal'
import { PayloadLidTests, RehearsedLidTests, type StoredLidTest, type TestKeys } from './test-repository'
import type { CheckedQuestion, LidScore, QuestionView } from './types'

/** The signed-in learner, as the review cards' access rules read them. */
export type LidLearner = Pick<SessionUser, 'accountStatus' | 'id' | 'role'>

/** A question card as the page shows it: the question without its key, and how often it was answered. */
export interface QuestionCardView {
  card: number
  question: QuestionView
  /** Answers so far: "I know this" is offered only on the first. */
  reps: number
}

/** A test as its page shows it: open, without any key; or finished, with the score and every answer checked. */
export type LidTestView =
  | { answeredAt: Record<string, number>; answers: GivenAnswers; id: number; kind: 'open'; msLeft: number; questions: QuestionView[] }
  | {
      checked: (CheckedQuestion & { question: QuestionView })[]
      finishedAt: string
      id: number
      kind: 'finished'
      score: LidScore
      /** Whether the end of the time handed it in, not the learner. */
      timeUp: boolean
    }

/** A finished test as a list names it. */
export interface FinishedTest {
  finishedAt: string
  id: number
  score: LidScore
}

const MINUTE = 60_000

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
    tests: PayloadLidTests = new PayloadLidTests(learner, payload),
  ) {
    this.cardStore = new PayloadReviewCards({ ...learner, collection: 'users' } as LidLearner, payload)
    this.tests = tests
  }

  private readonly tests: PayloadLidTests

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

  /**
   * The test that is running now, after handing in one whose time is over (a page closed before the end). While a test
   * runs nothing is checked, as in the real test: a check would give its key away.
   */
  private async runningTest(now: Date): Promise<null | StoredLidTest> {
    const open = await this.tests.findOpen()
    if (!open) return null
    if (!isOver(open.deadline, now)) return open
    await this.finishTest(open.id, {}, now)
    return null
  }

  /** Hands in a test whose time is over, so that every list and the download show it with its result. */
  async handInOverdue(now: Date): Promise<void> {
    await this.runningTest(now)
  }

  /** Checks an answer to a card, keeping nothing: the right option and the explanation. Not while a test runs. */
  async checkCard(cardId: unknown, given: unknown, now: Date): Promise<'during-test' | CheckedQuestion | null> {
    if (!isAnswer(given)) return null
    if (await this.runningTest(now)) return 'during-test'
    const found = await this.cardWithKey(cardId)
    return found && checked(found.key, given)
  }

  /**
   * Keeps an answer to a card that was in the state `reps` says. A wrong answer counts as again, whatever the page says;
   * "I know this" (`known`) is only for a right answer at the first time, and keeps the card from coming up again.
   */
  async rateCard(cardId: unknown, given: unknown, rating: unknown, reps: unknown, now: Date): Promise<'already-recorded' | 'recorded' | 'refused'> {
    if (!isAnswer(given) || !(rating === 'known' || reviewRatings.includes(rating as ReviewRating)) || !Number.isSafeInteger(reps)) return 'refused'
    if (await this.runningTest(now)) return 'refused'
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

  /** Checks an answer to a question the learner is asked, keeping nothing (a quiz); null for anything else. Not while a test runs. */
  async checkQuestion(questionId: unknown, given: unknown, now: Date): Promise<'during-test' | CheckedQuestion | null> {
    if (!isId(questionId) || !isAnswer(given)) return null
    if (await this.runningTest(now)) return 'during-test'
    const key = (await this.catalogue.keys([questionId], await this.state())).get(questionId)
    return key ? checked(key, given) : null
  }

  /** The picture of a question the learner is asked, or that one of their tests asked, whatever came of it since. */
  async picture(questionId: number): Promise<{ bytes: Buffer; type: string } | null> {
    return (await this.catalogue.picture(questionId, await this.state())) ?? ((await this.tests.hasAsked(questionId)) ? this.catalogue.picture(questionId, null, { asked: true }) : null)
  }

  /**
   * Begins a test as the real one (`chooseTestQuestions`), with its time held here, or goes on with the open one, with or
   * without a state now. One whose time is over is handed in first. A new test needs a state: `no-state`.
   */
  async beginTest(now: Date, random: () => number): Promise<'no-questions' | 'no-state' | number> {
    const running = await this.runningTest(now)
    if (running) return running.id
    const state = await this.state()
    if (!state) return 'no-state'
    const questions = await this.catalogue.list(state)
    const asked = chooseTestQuestions(
      questions.filter((question) => question.state === null),
      questions.filter((question) => question.state === state),
      random,
    )
    if (asked.length === 0) return 'no-questions'
    return this.tests.begin({ asked, deadline: new Date(now.getTime() + lidTest.minutes * MINUTE), now })
  }

  /** The right answers at the hand-in, by place in the test: what the score and the result list both go by. */
  private async keysAtHandIn(test: StoredLidTest): Promise<TestKeys> {
    const keys = await this.catalogue.keys(test.asked, null, { retired: true })
    return Object.fromEntries(test.asked.map((question, index) => [index, keys.get(question)?.answer ?? null]))
  }

  /** A test of the learner; one whose time is over is handed in first. Null for anything else. */
  async test(id: unknown, now: Date): Promise<LidTestView | null> {
    if (!isId(id)) return null
    let test = await this.tests.find(id)
    if (test && !test.finishedAt && isOver(test.deadline, now)) {
      await this.finishTest(id, {}, now)
      test = await this.tests.find(id)
    }
    if (!test) return null
    const views = new Map((await this.catalogue.views(test.asked, null, { retired: true })).map((view) => [view.id, view]))
    const questions = test.asked.flatMap((question) => views.get(question) ?? [])
    if (!test.finishedAt) {
      return { answeredAt: test.answeredAt, answers: test.answers, id: test.id, kind: 'open', msLeft: msLeft(test.deadline, now), questions }
    }
    const keys = await this.catalogue.keys(test.asked, null, { retired: true })
    return {
      checked: test.asked.flatMap((question, index) => {
        const view = views.get(question)
        const right = test.results?.[index]
        const answer = test.answers[index]
        if (!view || !isAnswer(right)) return []
        return [{ ...checked({ answer: right, explanation: keys.get(question)?.explanation ?? null, id: question }, isAnswer(answer) ? answer : null), question: view }]
      }),
      finishedAt: test.finishedAt.toISOString(),
      id: test.id,
      kind: 'finished',
      score: this.scoreOfTest(test),
      timeUp: endedByTime(test.deadline, test.finishedAt),
    }
  }

  /** A question without an answer is wrong, as in the test. */
  private scoreOfTest(test: StoredLidTest): LidScore {
    const right = test.asked.filter((_, index) => isAnswer(test.answers[index]) && test.answers[index] === test.results?.[index]).length
    return scoreOf(test.asked.length, right)
  }

  /** Of what the browser sends, the answers that can be ones to this test: by place, `a` to `d` or emptied. */
  private changesFor(test: StoredLidTest, sent: unknown): Changes {
    if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return {}
    return Object.fromEntries(
      test.asked.flatMap((_, index) => {
        const { answer, at } = ((sent as Record<string, unknown>)[index] ?? {}) as { answer?: unknown; at?: unknown }
        if (answer === undefined || !Number.isSafeInteger(at) || (at as number) <= 0) return []
        return answer === null || isAnswer(answer) ? [[String(index), { answer, at: at as number }]] : []
      }),
    )
  }

  /** Keeps answers to an open test. */
  async saveTest(id: unknown, sent: unknown, now: Date): Promise<SavedAnswers> {
    const test = isId(id) ? await this.tests.find(id) : null
    if (!test) return { kind: 'gone' }
    if (test.finishedAt) return { kind: 'finished' }
    const kept = await this.tests.save(test.id, this.changesFor(test, sent), now)
    if (!kept) return { kind: 'finished' }
    return { answeredAt: kept.answeredAt, answers: kept.answers, kind: 'open', msLeft: msLeft(kept.deadline, now), now: now.getTime() }
  }

  /** Hands an open test in, with the last answers if they are in time; false when there is none. */
  async finishTest(id: unknown, sent: unknown, now: Date): Promise<boolean> {
    const test = isId(id) ? await this.tests.find(id) : null
    if (!test || test.finishedAt) return false
    return this.tests.finish(test.id, this.changesFor(test, sent), await this.keysAtHandIn(test), now)
  }

  /** The last finished tests, the latest first. */
  async recentTests(limit = 5): Promise<FinishedTest[]> {
    return (await this.tests.findFinished(limit)).map((test) => ({ finishedAt: test.finishedAt!.toISOString(), id: test.id, score: this.scoreOfTest(test) }))
  }

  /** The open test, if there is one whose time is not over. */
  async openTest(now: Date): Promise<null | number> {
    return (await this.runningTest(now))?.id ?? null
  }

  /** The tab's overview: how far the learner is, the last tests, the topics and the settings. */
  async overview(now: Date): Promise<LidOverview> {
    // First: a test whose time is over is handed in, to be among the last tests.
    const openTest = await this.openTest(now)
    const settings = await this.settings()
    const [questions, readiness, tests] = await Promise.all([this.catalogue.list(settings.state), this.readiness(), this.recentTests()])
    const topics: Partial<Record<LidTopic, number>> = {}
    for (const { topic } of questions) topics[topic] = (topics[topic] ?? 0) + 1
    return { known: readiness.known, openTest, questions: readiness.questions, settings, tests, topics }
  }

  /**
   * How far the learner is: the questions asked of them, and how many of those they know: said "I know this" of, or
   * remember for three weeks.
   */
  async readiness(): Promise<{ known: number; questions: number }> {
    const [questions, cards] = await Promise.all([this.catalogue.list(await this.state()), this.ownCards()])
    const asked = new Set(questions.map(({ id }) => id))
    const known = cards.filter((card) => asked.has(Number(card.wordId)) && (card.known || card.scheduling.stability >= KNOWN_STABILITY_DAYS)).length
    return { known, questions: questions.length }
  }
}

/** What the tab "Leben in Deutschland" shows. */
export interface LidOverview {
  known: number
  openTest: null | number
  questions: number
  settings: LidSettings
  tests: FinishedTest[]
  /** How many questions each topic has for the learner. */
  topics: Partial<Record<LidTopic, number>>
}

/** With a `rehearsal`, hand-ins are only worked out into it, for a page that must not write (#221). */
export const lidServiceFor = (learner: LidLearner, payload: () => Promise<Payload> = getPayloadClient, rehearsal?: Rehearsal): LidService =>
  new LidService(learner, new PayloadLidCatalogue(payload), new PayloadExamProfiles(learner, payload), payload, rehearsal && new RehearsedLidTests(rehearsal, learner, payload))
