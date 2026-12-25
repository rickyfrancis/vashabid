'use server'

import { requireExam } from '@/features/account-features/require-feature.server'
import { tickFinished } from '../auto-tick.server'
import { speakingServiceFor } from './service'
import { examPath } from '@/features/exams/paths'

/** What one could say in this step, for two people who asked for it; null when there is no such task. */
export async function showPossibleAnswers(task: number, stage: string): Promise<null | string[]> {
  const { user } = await requireExam('dtz-b1')
  return speakingServiceFor(user).possibleAnswers(task, stage)
}

/** Keeps that the learner did this task today. The browser names the task and sends nothing else. */
export async function finishSpeakingTask(task: number): Promise<boolean> {
  const { user } = await requireExam('dtz-b1')
  const kept = await speakingServiceFor(user).finish(task, new Date())
  if (kept) await tickFinished(user, { href: examPath('dtz-b1', 'practise', 'speaking', task), kind: 'speaking' })
  return kept
}
