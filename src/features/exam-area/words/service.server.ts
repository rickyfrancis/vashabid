import 'server-only'

import { z } from 'zod'

import { examTopicKeys } from '@/features/exam/parts'
import type { Session } from '@/features/auth/types'
import { actingUser, getLearnerState, learningEngineFor, readLearnerState } from '@/features/learning/learner-state.server'
import { PayloadPlacementWords } from '@/features/placement-test/repository'
import { PayloadExamProfiles } from '../profile-repository'
import { PayloadExamWords } from './repository'
import { ExamWordsService, type GroupSource } from './service'
import type { PathPlace, TopicKey } from './types'

export const topicKeys: readonly TopicKey[] = [...examTopicKeys, 'other']

export const isTopicKey = (value: unknown): value is TopicKey => (topicKeys as readonly unknown[]).includes(value)
const isGroupSource = (value: unknown): value is GroupSource => value === 'path' || isTopicKey(value)

/** A place in the exam path as the quick check sends it back: a word's id and rank, or null for the start. */
const placeSchema = z
  .object({ id: z.number().int().positive().max(2_147_483_647), rank: z.number().int().nonnegative().max(2_147_483_647).nullable() })
  .strict()
  .nullable()

/** The site's secret, which also signs sessions: Payload doesn't start without it. */
function secret(): string {
  const value = process.env.PAYLOAD_SECRET
  if (!value) throw new Error('PAYLOAD_SECRET is not set')
  return value
}

/** The Words page of the exam area for the signed-in learner with the DTZ (`requireExam` first). */
export function examWordsFor(session: Session) {
  const user = actingUser(session)
  const service = new ExamWordsService({ list: new PayloadExamWords(), placement: new PayloadPlacementWords(), secret: secret() })
  const state = async (load = getLearnerState) => {
    const loaded = await load()
    if (!loaded) throw new Error('A learner state needs a session')
    return loaded
  }
  return {
    examPath: () => new PayloadExamProfiles(session.user).findExamPath(),
    finish: (input: unknown) => service.finish(learningEngineFor(user), user.id, input, new Date()),
    /** Null for what no quick check sends: an unknown topic or place. */
    group: async (from: unknown, after: unknown) => {
      const place = placeSchema.safeParse(after)
      return isGroupSource(from) && place.success ? service.group(await state(), { after: place.data as null | PathPlace, from }) : null
    },
    /** The Words page may be fetched ahead: it writes nothing (#221). */
    overview: async () => service.overview(await state(readLearnerState)),
    questions: async (ticked: unknown, language: 'bn' | 'en') =>
      service.questions(await state(), user.id, ticked, { language, now: new Date() }),
    topic: async (topic: TopicKey) => service.topic(await state(), topic),
  }
}
