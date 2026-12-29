import type { ExamPart, ExamTopic } from '@/features/exam/parts'
import type { ExamExplanation, ExamItemView, ExamTaskView } from '@/features/exam/types'
import type { AttemptMode, KeptAnswers } from './rules'

/** An exam task with exam items, as a list names it. */
export interface ListedItemTask {
  id: number
  part: ExamPart
  topic: ExamTopic
}

/** A task before it is begun: nothing of what is in it, so nobody sees it without an attempt. */
export interface ItemTaskView extends ListedItemTask {
  /** How many items were wrong and are to be done again now. */
  again: number
  /** The attempt that goes on; a task has one at a time. Null for practice without an answer yet, which can begin anew. */
  open: null | number
  timesDone: number
}

/** An exam item of an attempt; `number` is its number in the task. */
export interface AskedItem extends ExamItemView {
  index: number
  number: number
}

/** An exam item after checking. */
export interface CheckedItem {
  explanation: ExamExplanation
  given: null | string
  isRight: boolean
  right: string
  /** The published grammar topic the item is about, for its link (#147). */
  topic: null | { name: string; slug: string }
}

interface AttemptBase extends KeptAnswers {
  id: number
  /** Whether every item of the task is asked. */
  isWhole: boolean
  items: AskedItem[]
  mode: AttemptMode
  /** Hören: whether the recording has begun to play. */
  played: boolean
  repetition: boolean
  task: ExamTaskView
}

/** Only a finished attempt has right answers and explanations. */
export type AttemptView =
  | (AttemptBase & { checked: Record<string, CheckedItem>; kind: 'finished'; timeUp: boolean })
  | (AttemptBase & { kind: 'open'; msLeft: null | number })

/** What became of answers that were sent. `finished`: they came too late, or another window has handed in. */
export type SavedAnswers<Value = null | string> =
  | (KeptAnswers<Value> & {
      kind: 'open'
      msLeft: null | number
      /** The server's time in ms. */
      now: number
    })
  | { kind: 'finished' | 'gone' }

/** What the server answers to the page of an attempt. Handing in is answered with the result, which each part shapes itself. */
export type AttemptReply<Result, Value = null | string> = { kind: 'result'; result: Result } | { kind: 'signed-out' | 'switched-off' } | SavedAnswers<Value>
