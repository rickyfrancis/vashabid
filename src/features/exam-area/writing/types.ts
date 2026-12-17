import type { ExamTopic } from '@/features/exam/parts'
import type { ExamExplanation } from '@/features/exam/types'
import type { Grade, GradeComparison } from './grade'
import type { Letter } from './letter'
import type { GradingFailure, SubmissionMode, SubmissionState } from './states'

export interface ListedWritingTask {
  id: number
  /** Of the last letter that was graded. */
  points: null | number
  /** `open`: begun, and there is something left to do. */
  status: 'done' | 'new' | 'open'
  topic: ExamTopic
}

/** One version of a letter, for its writer. */
export interface LetterView extends Letter {
  failure: GradingFailure | null
  grade: Grade | null
  id: number
  revision: string
  state: SubmissionState
}

/** A letter task and what the learner has written for it. */
export interface WritingView {
  comparison: GradeComparison | null
  first: LetterView | null
  mode: null | SubmissionMode
  /** Only once there is nothing left to write. */
  model: { explanation: ExamExplanation | null; text: string } | null
  second: LetterView | null
  /** Under exam conditions, while the letter is being written. */
  secondsLeft: null | number
  task: { id: number; points: string[]; situation: string; topic: ExamTopic }
}

/** A letter on its way from the browser. */
export interface SentLetter {
  id: number
  /** The revisions this window has seen or sent. Another one in the database is from another window. */
  known: string[]
  letter: Letter
  /** The name of the new one, made up by the window. */
  revision: string
}

/** `closed`: there is no such draft (any more). */
export type SaveResult = { kind: 'closed' | 'other-copy' | 'saved' }
/** `unchanged`: the second version says the same as the first. */
export type HandInResult = { kind: 'closed' | 'handed-in' | 'other-copy' | 'unchanged' }

/** Whether the learner can have letters graded; `ask`: once they agree that these go to the provider. */
export type GradingOffer = { kind: 'agreed' | 'ask'; provider: string } | { kind: 'unavailable' }

/** What the page of a letter asks the server for. */
export type WritingRequest =
  | { letter: number; task: number; what: 'grade-again' }
  | { mode: string; task: number; what: 'begin' }
  | { provider: string; what: 'agree' }
  | { sent: SentLetter; task: number; what: 'hand-in' }
  | { sent: SentLetter; what: 'save' }
  | { task: number; what: 'begin-second' | 'read' }

/** Why the server does nothing for whoever asks. */
export type RefusedWhy = 'signed-out' | 'switched-off'
