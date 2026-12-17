import type { ExamTopic } from '@/features/exam/parts'
import type { Day } from '../days'
import type { SpeakingPart } from './run'

export interface ListedSpeakingTask {
  id: number
  part: SpeakingPart
  topic: ExamTopic
}

/** That a learner did a task on a day. */
export interface TaskDone {
  day: Day
  task: number
}

export type PractisedSpeakingTask = Practised<ListedSpeakingTask>
export type Practised<Task> = Task & { timesDone: number }

/** The tasks as they are offered: those not done yet first, then the one done longest ago. */
export function inPractiseOrder<Task extends { id: number }>(tasks: readonly Task[], done: readonly TaskDone[]): Practised<Task>[] {
  return tasks
    .map((task) => {
      const days = done.filter((entry) => entry.task === task.id).map(({ day }) => day)
      return { last: days.sort().at(-1) ?? '', task: { ...task, timesDone: days.length } }
    })
    .sort((a, b) => a.last.localeCompare(b.last) || a.task.id - b.task.id)
    .map(({ task }) => task)
}
