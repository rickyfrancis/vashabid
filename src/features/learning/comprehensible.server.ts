import 'server-only'

import { cache } from 'react'

import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import { LearningEngine } from './engine'
import { getLearnerState } from './learner-state.server'
import { PayloadContentIndex } from './repository'

/** A visitor has no vocabulary and no review: only the content index is read. */
const visitorEngine = () =>
  new LearningEngine({
    content: new PayloadContentIndex(),
    reviews: { findByLearner: async () => [], findByWord: async () => null },
    vocabulary: {
      add: async () => {},
      addMany: async () => 0,
      findByLearner: async () => [],
      findEntry: async () => null,
      markKnown: async () => {},
    },
  })

/**
 * The words comprehensible input (#38) judges this request's sentences
 * against, once per request: the signed-in learner's vocabulary, or a
 * visitor's batches 1 to the current batch they set. Null when comprehensible
 * input is off: nothing is read and pages show the plain view.
 */
export const getKnownWordIds = cache(async (): Promise<null | ReadonlySet<number>> => {
  const setup = await getLearningSetup()
  if (!setup.options.comprehensibleInput) return null

  const learnerState = await getLearnerState()
  if (learnerState) return learnerState.knownWordIds()

  const visitorState = await visitorEngine().load({
    currentBatch: setup.batch,
    kind: 'visitor',
    options: setup.options,
  })
  return visitorState.knownWordIds()
})
