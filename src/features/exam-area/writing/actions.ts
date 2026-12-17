'use server'

import { requireFeature } from '@/features/account-features/require-feature.server'
import { hasFeature } from '@/features/account-features/features'
import { ai } from '@/lib/ai'
import { writingServiceFor } from './service'
import type { HandInResult, SaveResult, SentLetter, WritingView } from './types'

/** The task and the learner's letters as they are now; null when there is no such task. */
export async function readWriting(task: number): Promise<null | WritingView> {
  const { user } = await requireFeature('exam')
  return writingServiceFor(user).open(task)
}

export async function beginWriting(task: number, mode: string): Promise<null | WritingView> {
  const { user } = await requireFeature('exam')
  const service = writingServiceFor(user)
  await service.begin(task, mode)
  return service.open(task)
}

export async function beginSecondVersion(task: number): Promise<null | WritingView> {
  const { user } = await requireFeature('exam')
  const service = writingServiceFor(user)
  await service.beginSecond(task)
  return service.open(task)
}

export async function saveLetter(sent: SentLetter): Promise<SaveResult> {
  const { user } = await requireFeature('exam')
  return writingServiceFor(user).save(sent)
}

/** Hands the letter in. Its grade is not waited for. */
export async function handInLetter(task: number, sent: SentLetter): Promise<HandInResult & { view: null | WritingView }> {
  const { user } = await requireFeature('exam')
  const service = writingServiceFor(user)
  return { ...(await service.handIn(sent)), view: await service.open(task) }
}

export async function gradeLetterAgain(task: number, letter: number): Promise<null | WritingView> {
  const { user } = await requireFeature('exam')
  const service = writingServiceFor(user)
  await service.gradeAgain(letter)
  return service.open(task)
}

/** The learner agrees that their texts go to the provider the page named. */
export async function agreeToAi(provider: string): Promise<{ kind: 'agreed' | 'failed' }> {
  const { user } = await requireFeature('exam')
  if (!hasFeature(user, 'ai')) return { kind: 'failed' }
  const { kind } = await ai().giveConsent(user, provider)
  return { kind: kind === 'agreed' ? 'agreed' : 'failed' }
}
