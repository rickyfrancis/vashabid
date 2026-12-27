import 'server-only'

import { cache } from 'react'

import { getSession } from '@/features/auth/session.server'
import { BatchRepository } from '@/features/batches/repository'
import { getKnownWordIds } from '@/features/learning/comprehensible.server'
import { actingUser, getLearnerState, readLearnerState } from '@/features/learning/learner-state.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import type { Shadower } from './choice'
import { PayloadShadowedSentences, PayloadShadowingSentences } from './repository'
import { ShadowingService } from './service'
import type { ShadowingPage, ShadowingSentences } from './types'

export function shadowingService(): ShadowingService {
  return new ShadowingService(new PayloadShadowingSentences(), (learner) => new PayloadShadowedSentences(learner))
}

/** Who asks for sentences: the signed-in learner, or a visitor with the batch they set. */
const getShadower = cache(async (): Promise<Shadower> => {
  const [session, { batch, options }] = await Promise.all([getSession(), getLearningSetup()])
  const sortsByComprehension = options.comprehensibleInput
  if (!session) {
    const knownWords = (await getKnownWordIds()) ?? new Set<number>()
    return { currentBatch: batch, kind: 'visitor', knownWords, lastShadowed: new Map(), sortsByComprehension }
  }

  const [state, lastShadowed] = await Promise.all([readLearnerState(), shadowingService().lastShadowedBy(actingUser(session))])
  return {
    currentBatch: state?.currentBatch() ?? null,
    kind: 'learner',
    knownWords: state?.knownWordIds() ?? new Set<number>(),
    lastShadowed,
    sortsByComprehension,
  }
})

/** The sentences of this request's session: opening on the one `asked` for, or after those `seen`. */
export async function getShadowingSentences(options: { asked?: string; seen?: readonly string[] }): Promise<ShadowingSentences> {
  const [shadower, setup] = await Promise.all([getShadower(), getLearningSetup()])
  return shadowingService().sentencesFor(shadower, {
    ...options,
    hideVulgarAndOffensiveWords: setup.options.hideVulgarAndOffensiveWords,
  })
}

/** The shadowing page of this request. It is opened by the learner, never fetched ahead, so it keeps the snapshot. */
export async function getShadowingPage(asked: string | undefined): Promise<ShadowingPage> {
  await getLearnerState()
  const [session, { currentBatch }, sentences] = await Promise.all([getSession(), getShadower(), getShadowingSentences({ asked })])
  return {
    ...sentences,
    readingHref: sentences.sentences.length === 0 ? await readingHref(currentBatch) : '/batches',
    signedIn: session !== null,
  }
}

/** The reading page of the learner's current batch; the batches where it has none. */
async function readingHref(batch: null | number): Promise<string> {
  const listed = batch === null ? null : await new BatchRepository().findByNumber(batch)
  return listed ? `/batches/${batch}/reading` : '/batches'
}
