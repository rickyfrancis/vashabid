import type { GradingFailure, StudyAttemptState } from '../../writing/states'
import type { GradingOffer } from '../../writing/types'
import type { StudyGrade } from './verdict'

/** A letter the learner had checked, for its writer. */
export interface AttemptView {
  failure: GradingFailure | null
  grade: null | StudyGrade
  id: number
  /** When it was sent. */
  sentAt: number
  state: StudyAttemptState
  text: string
}

/** What the Write mode shows of the checks of one study letter: the latest first. */
export interface CheckView {
  attempts: AttemptView[]
  offer: GradingOffer
}

/** `unchanged`: this very text has been checked, or is being checked. `busy`: another one is still being checked. */
export type CheckResult = 'busy' | 'not-taken' | 'sent' | 'too-short' | 'unchanged'

/** What the Write mode asks the server for. `account` is the one the page was made for. */
export type CheckRequest = { account: number; letter: string } & (
  | { attempt: number; what: 'again' }
  | { take: string; text: string; what: 'check' }
  | { what: 'read' }
)
