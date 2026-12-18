import type { FederalState, LidAnswer, LidTopic } from '@/features/exam/lid'

/** A catalogue question as a list names it: what it is about, nothing of what it asks. */
export interface ListedQuestion {
  id: number
  number: number
  state: FederalState | null
  topic: LidTopic
}

/** A catalogue question as a learner is asked it: without the right option and the explanation. */
export interface QuestionView extends ListedQuestion {
  options: string[]
  /** Its picture's text alternative and credit; the picture itself comes from its own address. */
  picture: { alt: string; credit: null | string } | null
  question: string
}

/** What checking an answer says: the right option and, where the catalogue has one, why. */
export interface CheckedQuestion {
  explanation: { english: string; german: string } | null
  given: LidAnswer | null
  isRight: boolean
  right: LidAnswer
}

/** The outcome of a test: how many right of how many, and whether that passes or counts for naturalisation. */
export interface LidScore {
  naturalisation: boolean
  passed: boolean
  right: number
  total: number
}
