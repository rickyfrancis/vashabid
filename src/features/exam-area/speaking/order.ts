import type { ExamTopic } from '@/features/exam/parts'
import type { Day } from '../days'
import type { SpeakingPart } from './run'

export interface ListedSpeakingTask {
  id: number
  part: SpeakingPart
  topic: ExamTopic
}

/** That a learner did a speaking task on a day. */
export interface SpeakingDone {
  day: Day
  task: number
}

export type PractisedSpeakingTask = ListedSpeakingTask & { timesDone: number }

/** The tasks as they are offered: those not done yet first, then the one done longest ago. */
export function inPractiseOrder(tasks: readonly ListedSpeakingTask[], done: readonly SpeakingDone[]): PractisedSpeakingTask[] {
  return tasks
    .map((task) => {
      const days = done.filter((entry) => entry.task === task.id).map(({ day }) => day)
      return { last: days.sort().at(-1) ?? '', task: { ...task, timesDone: days.length } }
    })
    .sort((a, b) => a.last.localeCompare(b.last) || a.task.id - b.task.id)
    .map(({ task }) => task)
}
