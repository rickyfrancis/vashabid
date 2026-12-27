import 'server-only'

import { hasExam } from '@/features/account-features/features'
import type { Session } from '@/features/auth/types'
import { GrammarRepository } from '@/features/grammar/repository'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { grammarPathEngineFor } from '@/features/learning/grammar-path.server'
import { actingUser, readLearnerState } from '@/features/learning/learner-state.server'
import type { ReviewPreview } from '@/features/learning/review-engine'
import { PayloadMistakeCards } from '@/features/learning/mistake-cards'
import { reviewForSession } from '@/features/learning/review.server'
import { ReadingSentenceRepository } from '@/features/reading/repository'
import { getShadowingSentences } from '@/features/shadowing/shadowing.server'
import { parseEmailSettings } from '@/lib/email/settings'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { PayloadExamAttempts } from './attempts-repository'
import { dayNumber, endOfSiteDay, type Day } from './days'
import { finishedOn } from './finished-today.server'
import { PayloadLidCatalogue } from './lid/catalogue-repository'
import { listeningServiceFor } from './listening/service'
import { nextTopic } from './next-topic'
import { readPlan, signPlan } from './plan-seal'
import { overdueAsShown } from './overdue'
import type { DayBasis } from './plan'
import { PayloadExamProfiles } from './profile-repository'
import { planGaps } from './readiness/readiness'
import { areasOf } from './readiness/service'
import { readingServiceFor } from './reading/service'
import { speakingServiceFor } from './speaking/service'
import { taskOfTheDay } from './speaking/turn'
import { TodayService, type ShownPlan, type DaySource } from './today-service'
import { writingServiceFor } from './writing/service'

/** Everything a review brings, as the review page counts it. */
const cardsIn = ({ dueCards, newCollocationCards = 0, newFormCards = 0, newPhraseCards = 0, newWords }: ReviewPreview) =>
  dueCards + newWords + newCollocationCards + newFormCards + newPhraseCards

/** The cards of a whole day. */
export async function cardsUntilTheEndOf(day: string): Promise<number> {
  const review = await reviewForSession()
  if (!review) return 0
  return cardsIn(await review.service.preview(review.learner, endOfSiteDay(day)))
}

/** When there is something to review, as the review page finds it; null if there is nothing until that day ends. */
async function nextCards(now: Date, day: string): Promise<'now' | Date | null> {
  const review = await reviewForSession()
  if (!review) return null
  const { learner, service } = review
  return cardsIn(await service.preview(learner, now)) > 0 ? 'now' : service.nextCardsAt(learner, endOfSiteDay(day))
}

/** How far back mistake cards count for the next grammar topic (#147). */
const MISTAKE_DAYS = 14

/**
 * The next grammar topic: the one with the most recent mistake cards, or else the grammar path's next. The exam needs all
 * of them, so it doesn't matter whether the learner chose the grammar path.
 */
async function grammarFor(session: Session, kept: DayBasis['grammar']): Promise<DayBasis['grammar']> {
  const topics = await new GrammarRepository().findPublishedTitles()
  if (kept && topics.some(({ slug }) => slug === kept.slug)) return kept
  const since = new Date(Date.now() - MISTAKE_DAYS * 24 * 60 * 60_000)
  const [state, { options }, mistakes] = await Promise.all([
    readLearnerState(),
    getLearningSetup(),
    new PayloadMistakeCards(actingUser(session)).countByTopic(since),
  ])
  // A topic's page has its "Mark as done" only with the grammar path on.
  return state && nextTopic(topics, await grammarPathEngineFor(actingUser(session)).load(state), options.grammarPath, mistakes)
}

async function batchToRead(kept: null | number): Promise<null | number> {
  const sentences = new ReadingSentenceRepository()
  for (const batch of [kept, (await readLearnerState())?.currentBatch() ?? null]) {
    if (batch !== null && (await sentences.findPublishedByBatch(batch)).length > 0) return batch
  }
  return null
}

async function speakingFor(session: Session, day: string, kept: DayBasis['speaking']): Promise<DayBasis['speaking']> {
  const tasks = await speakingServiceFor(session.user).tasks()
  const task = tasks.find(({ id }) => id === kept?.id) ?? taskOfTheDay(tasks, day)
  return task && { id: task.id, part: task.part }
}

/** The letter that is open, or else the next new one, or else the one done longest ago; `kept` stays while its task is there. */
async function writingFor(session: Session, kept: DayBasis['writing']): Promise<DayBasis['writing']> {
  const tasks = (await writingServiceFor(session.user, { rehearsal: await overdueAsShown(session.user) }).tasks()).filter(({ isRetired, status }) => !isRetired || status === 'open')
  const task = tasks.find(({ id }) => id === kept?.id) ?? tasks[0]
  return task ? { id: task.id } : null
}

/**
 * "Leben in Deutschland" (#152): while the catalogue has questions for the learner and its day has not passed; first
 * while its date is before the German test's.
 */
async function lidFor(session: Session, day: Day): Promise<DayBasis['lid']> {
  const profiles = new PayloadExamProfiles(session.user)
  const [{ date, state }, profile] = await Promise.all([profiles.findLid(), profiles.find()])
  if (date !== null && dayNumber(date) < dayNumber(day)) return null
  if ((await new PayloadLidCatalogue().list(state)).length === 0) return null
  return { first: date !== null && profile?.examDate != null && dayNumber(date) < dayNumber(profile.examDate) }
}

/**
 * Asks the site itself. It reads the learner's work with what is overdue handed in only in memory: the pages that ask it
 * may be fetched ahead and write nothing (#221).
 */
export const sourceFor = (session: Session): DaySource => ({
  cards: cardsUntilTheEndOf,
  finished: (day) => finishedOn(session.user, day),
  gaps: async () => planGaps(await areasOf(session.user, new Date(), getPayloadClient, await overdueAsShown(session.user))),
  grammar: (kept) => grammarFor(session, kept),
  hoeren: async (kept) => listeningServiceFor(session.user, getPayloadClient, undefined, await overdueAsShown(session.user)).items.suggestion(new Date(), kept),
  lesen: async (kept) => readingServiceFor(session.user, getPayloadClient, await overdueAsShown(session.user)).items.suggestion(new Date(), kept),
  lastMock: () => new PayloadExamAttempts(session.user).latestMockDay(),
  lid: (day) => lidFor(session, day),
  takesLid: hasExam(session.user, 'lid'),
  nextCards,
  readingBatch: batchToRead,
  shadowing: async () => (await getShadowingSentences({})).sentences.length > 0,
  speaking: (day, kept) => speakingFor(session, day, kept),
  writing: (kept) => writingFor(session, kept),
})

export const todayServiceFor = (session: Session): TodayService =>
  new TodayService(new PayloadExamProfiles(session.user), sourceFor(session), parseEmailSettings(process.env) && { confirmed: session.user.addressConfirmed === true })

/** The site's secret, which also signs sessions: Payload doesn't start without it. */
function secret(): string {
  const value = process.env.PAYLOAD_SECRET
  if (!value) throw new Error('PAYLOAD_SECRET is not set')
  return value
}

/** What Today showed and has not stored, for its page to send once it is on screen (#221). */
export const sealPlan = (session: Session, plan: null | ShownPlan): string | undefined => (plan ? signPlan(plan, session.user.id, secret()) : undefined)

/**
 * Stores the plan of a seal made for this learner; anything else is left alone. False when another plan is stored than
 * the one sent (`TodayService.keep`).
 */
export async function keepSealedPlan(session: Session, sealed: string, now: Date): Promise<boolean> {
  const plan = readPlan(sealed, secret(), session.user.id)
  return plan ? todayServiceFor(session).keep(plan, now) : true
}
