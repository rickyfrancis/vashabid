import 'server-only'

import { cache } from 'react'

import type { Session } from '@/features/auth/types'
import { lidTopics } from '@/features/exam/lid'
import { dictationServiceFor } from './dictation/service'
import { lidServiceFor } from './lid/service'
import { listeningServiceFor } from './listening/service'
import { readingServiceFor } from './reading/service'
import { speakingServiceFor } from './speaking/service'
import { examWordsFor, isTopicKey } from './words/service.server'
import { writingServiceFor } from './writing/service'

/**
 * What a task page of the exam area shows, or null where there is none (#166). Its gate asks before the page's loading
 * state begins, so that a missing one answers 404; the page then asks again and gets the same answer: each is asked
 * once for a request.
 */
const number = (id: string) => (/^\d{1,10}$/.test(id) ? Number(id) : null)

export const listeningToBegin = cache(async ({ user }: Session, id: string) => {
  const service = listeningServiceFor(user)
  const task = number(id) === null ? null : await service.items.task(Number(id), new Date())
  const seconds = task && (await service.recordingSeconds(task.id))
  return task && seconds ? { seconds, task } : null
})

export const listeningAttempt = cache(async ({ user }: Session, id: string) =>
  number(id) === null ? null : listeningServiceFor(user).result(Number(id), new Date()),
)

export const readingToBegin = cache(async ({ user }: Session, id: string) =>
  number(id) === null ? null : readingServiceFor(user).items.task(Number(id), new Date()),
)

export const readingAttempt = cache(async ({ user }: Session, id: string) =>
  number(id) === null ? null : readingServiceFor(user).result(Number(id), new Date()),
)

export const letterTask = cache(async ({ user }: Session, id: string) => (number(id) === null ? null : writingServiceFor(user).open(Number(id))))

export const speakingTask = cache(async ({ user }: Session, id: string) => (number(id) === null ? null : speakingServiceFor(user).open(Number(id))))

export const dictationTask = cache(async ({ user }: Session, id: string) =>
  number(id) === null ? null : dictationServiceFor(user).task(Number(id), new Date()),
)

export const lidQuizTopic = cache(async (_session: Session, topic: string) => (Object.hasOwn(lidTopics, topic) ? (topic as keyof typeof lidTopics) : null))

export const lidTest = cache(async ({ user }: Session, id: string) => (number(id) === null ? null : lidServiceFor(user).test(Number(id), new Date())))

export const wordsOfTopic = cache(async (session: Session, topic: string) => (isTopicKey(topic) ? examWordsFor(session).topic(topic) : null))
