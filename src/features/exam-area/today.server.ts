import 'server-only'

import type { Session } from '@/features/auth/types'
import { GrammarRepository } from '@/features/grammar/repository'
import { grammarPathEngineFor } from '@/features/learning/grammar-path.server'
import { actingUser, getLearnerState } from '@/features/learning/learner-state.server'
import { reviewForSession } from '@/features/learning/review.server'
import { ReadingSentenceRepository } from '@/features/reading/repository'
import { getShadowingSentences } from '@/features/shadowing/shadowing.server'
import { nextTopic } from './next-topic'
import type { DayBasis } from './plan'
import { PayloadExamProfiles } from './profile-repository'
import { speakingServiceFor } from './speaking/service'
import { TodayService } from './today-service'
import { writingServiceFor } from './writing/service'

async function waitingCards(): Promise<number> {
  const review = await reviewForSession()
  if (!review) return 0
  const { dueCards, newWords } = await review.service.preview(review.learner)
  return dueCards + newWords
}

/** The next grammar topic. The exam needs all of them, so it doesn't matter whether the learner chose the grammar path. */
async function nextGrammar(session: Session): Promise<DayBasis['grammar']> {
  const [state, topics] = await Promise.all([getLearnerState(), new GrammarRepository().findPublishedTitles()])
  return state && nextTopic(topics, await grammarPathEngineFor(actingUser(session)).load(state))
}

async function batchToRead(): Promise<null | number> {
  const batch = (await getLearnerState())?.currentBatch() ?? null
  return batch !== null && (await new ReadingSentenceRepository().findPublishedByBatch(batch)).length > 0 ? batch : null
}

/** What there is to do now for the signed-in learner, from the parts of the site that know it. */
async function basisNow(session: Session): Promise<DayBasis> {
  const [cards, grammar, readingBatch, shadowing, tasks, letters] = await Promise.all([
    waitingCards(),
    nextGrammar(session),
    batchToRead(),
    getShadowingSentences({}).then(({ sentences }) => sentences.length > 0),
    speakingServiceFor(session.user).tasks(),
    writingServiceFor(session.user).tasks(),
  ])
  return {
    cards,
    grammar,
    readingBatch,
    shadowing,
    speaking: tasks[0] ? { id: tasks[0].id, part: tasks[0].part } : null,
    writing: letters[0] ? { id: letters[0].id } : null,
  }
}

export const todayServiceFor = (session: Session): TodayService =>
  new TodayService(new PayloadExamProfiles(session.user), () => basisNow(session))
