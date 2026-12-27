import 'server-only'

import type { GrammarExercise } from '@payload-types'
import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { toPlayableExercise } from '@/features/grammar/exercises/view-model'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { findBySlug, findPublished } from '@/lib/payload'
import { LearningEngine } from './engine'
import { GrammarPathEngine, type GrammarPathState } from './grammar-path'
import { CachedGrammarIndex, PayloadGrammarIndex, PayloadGrammarProgress } from './grammar-path-repository'
import { GrammarProgressService, type GrammarActor } from './grammar-progress-service'
import { actingUser, readLearnerState } from './learner-state.server'
import { PayloadContentIndex } from './repository'

/**
 * The grammar index, shared by every request of the process for 5 minutes: an
 * editor's change to a topic's sentences or exercises shows in readiness
 * within that time.
 */
const grammarIndex = new CachedGrammarIndex(new PayloadGrammarIndex(), 5 * 60_000)

/** The grammar path acting for the signed-in learner (their own access applies). */
export function grammarPathEngineFor(user: GrammarActor): GrammarPathEngine {
  return new GrammarPathEngine({ grammar: grammarIndex, progress: new PayloadGrammarProgress(user) })
}

/** A visitor has no vocabulary and no review: only the content index is read. */
const nothingStored = {
  add: async () => {},
  addMany: async () => 0,
  findByLearner: async () => [],
  findEntry: async () => null,
  markKnown: async () => {},
}

/**
 * The grammar path for this request, once per request: the signed-in
 * learner's (their vocabulary, results and done marks) or a visitor's (their
 * current batch from the cookie). Null when the grammar path is off: the
 * grammar pages then show the plain view. It writes nothing (#221): the list
 * may be fetched ahead.
 */
export const getGrammarPath = cache(async (): Promise<GrammarPathState | null> => {
  const [setup, session] = await Promise.all([getLearningSetup(), getSession()])
  if (!setup.options.grammarPath) return null

  if (session) {
    const learnerState = await readLearnerState()
    if (!learnerState) return null
    return grammarPathEngineFor(actingUser(session)).load(learnerState)
  }

  const visitorState = await new LearningEngine({
    content: new PayloadContentIndex(),
    reviews: { findByLearner: async () => [], findByWord: async () => null },
    vocabulary: nothingStored,
  }).load({ currentBatch: setup.batch, kind: 'visitor', options: setup.options })
  return new GrammarPathEngine({
    grammar: grammarIndex,
    progress: {
      findDoneMarks: async () => [],
      findResults: async () => [],
      saveAttempt: async () => {},
      setDoneMark: async () => {},
    },
  }).load(visitorState)
})

/** A published, active exercise as the player plays it (the public's view), to grade an answer against. */
async function findPublishedExercise(id: number) {
  const { docs } = await findPublished('grammar-exercises', {
    depth: 0,
    limit: 1,
    where: { and: [{ id: { equals: id } }, { lifecycleStatus: { equals: 'active' } }] },
  })
  const exercise = docs[0] as GrammarExercise | undefined
  return exercise ? toPlayableExercise(exercise) : null
}

/** A published, active topic's id by its page's slug. */
async function findPublishedTopicId(slug: string): Promise<number | null> {
  const topic = (await findBySlug('grammar-topics', slug, { depth: 0, select: { lifecycleStatus: true } })) as
    | { id: number; lifecycleStatus?: string | null }
    | null
  return topic && topic.lifecycleStatus !== 'archived' ? Number(topic.id) : null
}

export function grammarProgressService(): GrammarProgressService {
  return new GrammarProgressService(grammarPathEngineFor, findPublishedExercise, findPublishedTopicId)
}

