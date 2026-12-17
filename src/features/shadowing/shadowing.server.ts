import 'server-only'

import { getSession } from '@/features/auth/session.server'
import { getKnownWordIds } from '@/features/learning/comprehensible.server'
import { actingUser, getLearnerState } from '@/features/learning/learner-state.server'
import { getLearningSetup } from '@/features/learning-options/learning-setup.server'
import type { Shadower } from './choice'
import { PayloadShadowedSentences, PayloadShadowingSentences } from './repository'
import { ShadowingService } from './service'
import type { ShadowingSentences } from './types'

export function shadowingService(): ShadowingService {
  return new ShadowingService(new PayloadShadowingSentences(), (learner) => new PayloadShadowedSentences(learner))
}

/** Who asks for sentences: the signed-in learner, or a visitor with the batch they set. */
async function getShadower(): Promise<Shadower> {
  const [session, { batch, options }] = await Promise.all([getSession(), getLearningSetup()])
  const sortsByComprehension = options.comprehensibleInput
  if (!session) {
    const knownWords = (await getKnownWordIds()) ?? new Set<number>()
    return { currentBatch: batch, kind: 'visitor', knownWords, lastShadowed: new Map(), sortsByComprehension }
  }

  const [state, lastShadowed] = await Promise.all([getLearnerState(), shadowingService().lastShadowedBy(actingUser(session))])
  return {
    currentBatch: state?.currentBatch() ?? null,
    kind: 'learner',
    knownWords: state?.knownWordIds() ?? new Set<number>(),
    lastShadowed,
    sortsByComprehension,
  }
}

/** The sentences of this request's session: opening on the one `asked` for, or after those `seen`. */
export async function getShadowingSentences(options: { asked?: string; seen?: readonly string[] }): Promise<ShadowingSentences> {
  const [shadower, setup] = await Promise.all([getShadower(), getLearningSetup()])
  return shadowingService().sentencesFor(shadower, {
    ...options,
    hideVulgarAndOffensiveWords: setup.options.hideVulgarAndOffensiveWords,
  })
}
