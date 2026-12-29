import 'server-only'

import { cache } from 'react'

import type { Session } from '@/features/auth/types'
import { lidTopics } from '@/features/exam/lid'
import { dictationServiceFor } from './dictation/service'
import { lidServiceFor } from './lid/service'
import { mockServiceFor } from './mock/service'
import { listeningServiceFor } from './listening/service'
import { readingServiceFor } from './reading/service'
import { sheetServiceFor } from './sheets/service'
import { conversationFor, isConversationTask } from './speaking/conversation/service'
import { speakingPracticeFor } from './speaking/practice/service'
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

/** A task of Sprechen to record alone, or Teil 3 with the AI partner (#149, #155). */
export const recordTask = cache(async ({ user }: Session, id: string) => {
  if (number(id) === null) return null
  if (await isConversationTask(id)) {
    const view = await conversationFor(user).open(Number(id))
    return view && ({ kind: 'conversation', view } as const)
  }
  const view = await speakingPracticeFor(user).open(Number(id))
  return view && ({ kind: 'alone', view } as const)
})

/** A mock exam: its open section, or its result (#151). */
export const mockView = cache(async ({ user }: Session, id: string) => (number(id) === null ? null : mockServiceFor(user).view(Number(id), new Date())))

/** Sprechen of a mock exam, once its written exam is closed: null where there is none. */
export const mockSpeaking = cache(async ({ user }: Session, id: string) => {
  if (number(id) === null) return null
  const service = mockServiceFor(user)
  const now = new Date()
  const [tasks, alone] = await Promise.all([service.speaking(Number(id), now), service.speakingAlone(Number(id), now)])
  return tasks && tasks.length > 0 ? { alone, tasks } : null
})

/** A task of a mock exam's Sprechen done alone. */
export const mockRecordTask = cache(async ({ user }: Session, mock: string, task: string) =>
  number(mock) === null || number(task) === null ? null : speakingPracticeFor(user).open(Number(task), { mock: Number(mock) }),
)

/** The printed answer sheet of a form, to type its marks in. */
export const mockSheet = cache(async ({ user }: Session, form: string) => (number(form) === null ? null : mockServiceFor(user).sheet(Number(form))))

/** An answer sheet of the learner (#256); another's is not there. */
export const sheetView = cache(async ({ user }: Session, id: string) => (number(id) === null ? null : sheetServiceFor(user).view(Number(id))))
