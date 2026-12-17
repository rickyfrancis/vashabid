import type { ExamPart } from '@/features/exam/parts'
import type { WordDetailRelatedWordViewModel } from '@/features/words/types'
import type { AttemptMode, GivenAnswers } from '../item-tasks/rules'
import type { AskedItem, CheckedItem } from '../item-tasks/types'
import type { TextPiece } from './text-pieces'

export const readingParts = ['lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'] as const satisfies readonly ExamPart[]
export type ReadingPart = (typeof readingParts)[number]
export const isReadingPart = (part: string): part is ReadingPart => readingParts.some((reading) => reading === part)

export interface ReadingText {
  heading: null | string
  pieces: TextPiece[]
}

interface ReadingAttemptBase {
  answers: GivenAnswers
  id: number
  /** Whether every item of the task is asked. */
  isWhole: boolean
  items: AskedItem[]
  mode: AttemptMode
  part: ReadingPart
  repetition: boolean
  situation: null | string
  /** The task's id. */
  task: number
  texts: ReadingText[]
}

/** An attempt at a reading task as its page gets it: right answers and explanations only when it is finished. */
export type ReadingAttemptView =
  | (ReadingAttemptBase & { checked: Record<string, CheckedItem>; kind: 'finished'; timeUp: boolean })
  | (ReadingAttemptBase & { kind: 'open'; msLeft: null | number })

/** A finished attempt, and the task of the same part to go on with. */
export interface ReadingResult {
  attempt: ReadingAttemptView
  nextTaskId: null | number
}

/** A word somebody tapped, with a few of its meanings. */
export type TappedWord = Pick<WordDetailRelatedWordViewModel, 'article' | 'headword' | 'slug' | 'support'>
