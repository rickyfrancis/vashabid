import 'server-only'

import { examTopicKeys } from '@/features/exam/parts'
import type { Session } from '@/features/auth/types'
import { actingUser, getLearnerState, learningEngineFor } from '@/features/learning/learner-state.server'
import { PayloadPlacementWords } from '@/features/placement-test/repository'
import { PayloadExamProfiles } from '../profile-repository'
import { PayloadExamWords } from './repository'
import { ExamWordsService, type GroupSource } from './service'
import type { TopicKey } from './types'

export const topicKeys: readonly TopicKey[] = [...examTopicKeys, 'other']

export const isTopicKey = (value: unknown): value is TopicKey => (topicKeys as readonly unknown[]).includes(value)
const isGroupSource = (value: unknown): value is GroupSource => value === 'path' || isTopicKey(value)

/** The Words page of the exam area for the signed-in learner with the exam feature (`requireFeature` first). */
export function examWordsFor(session: Session) {
  const user = actingUser(session)
  const service = new ExamWordsService({ list: new PayloadExamWords(), placement: new PayloadPlacementWords() })
  const state = async () => {
    const loaded = await getLearnerState()
    if (!loaded) throw new Error('A learner state needs a session')
    return loaded
  }
  return {
    examPath: () => new PayloadExamProfiles(session.user).findExamPath(),
    finish: (input: unknown) => service.finish(learningEngineFor(user), user.id, input, new Date()),
    /** Null for what no quick check sends: an unknown topic or place. */
    group: async (from: unknown, after: unknown) =>
      isGroupSource(from) && Number.isInteger(after) && (after as number) >= -1
        ? service.group(await state(), { after: after as number, from })
        : null,
    overview: async () => service.overview(await state()),
    service,
    topic: async (topic: TopicKey) => service.topic(await state(), topic),
  }
}
