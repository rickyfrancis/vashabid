import 'server-only'

import type { ActingLearner } from '@/features/learning/repository'
import { kindOf } from '@/lib/error-kind'
import { PayloadExamProfiles } from './profile-repository'
import { tickFinishedTask, type PlanTarget } from './today-service'
import { examPath } from '@/features/exams/paths'

/**
 * Ticks the plan entry of today that leads to a task, now that its result is saved (#170). It never fails: the result is
 * kept, and what went wrong goes to the log as its kind alone.
 */
export async function tickFinished(learner: ActingLearner, target: PlanTarget, now = new Date()): Promise<void> {
  try {
    await tickFinishedTask(new PayloadExamProfiles(learner), target, now)
  } catch (error) {
    console.error(`A plan entry could not be ticked (${kindOf(error)}).`)
  }
}

/** For a service of tasks with items: it tells which task of which kind is finished. */
export const tickWhenFinished =
  (learner: ActingLearner, kind: 'hoeren' | 'lesen', where: 'listening' | 'reading') => (task: number, now: Date) =>
    tickFinished(learner, { href: examPath('dtz-b1', 'practise', where, task), kind }, now)
