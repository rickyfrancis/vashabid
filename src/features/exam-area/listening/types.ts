import type { ExamPart } from '@/features/exam/parts'
import type { AttemptMode, KeptAnswers } from '../item-tasks/rules'
import type { AskedItem, CheckedItem } from '../item-tasks/types'
import type { TextPiece } from '../reading/text-pieces'

export const listeningParts = ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4'] as const satisfies readonly ExamPart[]
export type ListeningPart = (typeof listeningParts)[number]
export const isListeningPart = (part: string): part is ListeningPart => listeningParts.some((listening) => listening === part)
/** The parts whose sentences can be practised as dictation. */
export const dictationParts = ['hoeren-1', 'hoeren-2'] as const satisfies readonly ListeningPart[]

interface ListeningAttemptBase extends KeptAnswers {
  /** Hören 4: the statement the example's speaker has, shown solved. */
  example: null | { statement: string }
  id: number
  isWhole: boolean
  items: AskedItem[]
  mode: AttemptMode
  part: ListeningPart
  /** Whether the recording has begun to play: under exam conditions it does not play again. */
  played: boolean
  repetition: boolean
  situation: null | string
  /** Hören 4: the statements to match, `a` to `f`. */
  statements: string[]
  /** The task's id. */
  task: number
}

/** A turn of the transcript, after checking: who says it, and what, with the proving passages marked. */
export interface HeardTurn {
  pieces: TextPiece[]
  speaker: string
}

/** An attempt at a listening task as its page gets it: right answers, explanations and transcript only when it is finished. */
export type ListeningAttemptView =
  | (ListeningAttemptBase & {
      checked: Record<string, CheckedItem>
      /** Whether its sentences can be practised as dictation. */
      dictation: boolean
      kind: 'finished'
      /** None when the task's audio is gone since: the result stays. */
      recording: null | { seconds: number }
      timeUp: boolean
      transcript: { place: null | string; turns: HeardTurn[] }
    })
  | (ListeningAttemptBase & {
      kind: 'open'
      msLeft: null | number
      recording: { seconds: number }
      /** Under exam conditions: how long the items may still be read before the recording; null in practice. */
      readingMsLeft: null | number
    })

export interface ListeningResult {
  attempt: ListeningAttemptView
  nextTaskId: null | number
}
