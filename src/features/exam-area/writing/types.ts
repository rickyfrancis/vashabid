import type { ExamTopic } from '@/features/exam/parts'
import type { ExamExplanation } from '@/features/exam/types'
import type { Grade, GradeComparison } from './grade'
import type { Letter } from './letter'
import type { PersonPointsView } from './person/points'
import type { GradingFailure, SubmissionMode, SubmissionState } from './states'

export interface ListedWritingTask {
  id: number
  /** It is given to nobody new any more, but this learner has begun it. */
  isRetired: boolean
  /** Of the last letter that was graded, or that a person gave points (#157); theirs count where they exist. */
  points: null | number
  /** Whose the points are: `ai` is a practice estimate. */
  pointsBy: 'ai' | 'person' | null
  /** `open`: begun, and there is something left to do. A letter that was finished without a grade is done too. */
  status: 'done' | 'new' | 'open'
  topic: ExamTopic
  /** Where the idea for the topic came from (#282), where it is named. */
  topicIdea?: null | string
}

/** A grammar topic, for its link. */
export interface TopicLink {
  id: number
  name: string
  slug: string
}

/**
 * What is done with a correction of the grade (#147), in the grade's order. `card`: the learner practises it.
 * `choosable`: the AI named no topic, so the learner may choose one. `topic`: the card's, or else the one the AI named.
 */
export interface CorrectionPractice {
  card: boolean
  choosable: boolean
  topic: null | TopicLink
}

/**
 * A letter written by hand (#157): its photos while they are kept, and what the AI read in them. `state` is that of the
 * reading: `draft` while the learner takes the photos.
 */
export interface HandwritingView {
  failure: GradingFailure | null
  /** What was read went into the letter, which was empty. */
  filledIn: boolean
  photos: { id: number }[]
  /** They were deleted: the letter was handed in, or they were 7 days old. */
  photosGone: boolean
  /** When the photos are deleted at the latest; null without any. */
  photosUntil: null | number
  /** What the AI read, as written: `[?]` for what it could not read. Not readable: the photos show no letter. */
  read: null | { readable: boolean; text: string }
  state: SubmissionState
  /** The learner chose to type the letter from their pages (review 1): the editor stays, also after a reload. */
  typesItself: boolean
}

/** A photo on its way from the browser: `take` names it, so that one sent again after a lost answer is kept once. */
export interface SentPhoto {
  bytes: Buffer
  letter: unknown
  take: unknown
}

export type PhotoRefusal = 'busy' | 'closed' | 'full' | 'heic' | 'invalid' | 'not-a-photo' | 'too-large' | 'too-many-pixels'
export type PhotoResult = { id: number; kind: 'added' } | { kind: 'refused'; reason: PhotoRefusal }

/** One version of a letter, for its writer. */
export interface LetterView extends Letter {
  failure: GradingFailure | null
  grade: Grade | null
  /** Null when it is typed. */
  handwriting: HandwritingView | null
  /** What a person gave it (#157), beside the AI's grade. */
  personPoints: null | PersonPointsView
  /** One for each correction of the grade; empty without one. */
  practice: CorrectionPractice[]
  id: number
  revision: string
  /** When it was last changed. */
  savedAt: number
  state: SubmissionState
  version: 1 | 2
}

/** A letter task and what the learner has written for it. */
export interface WritingView {
  comparison: GradeComparison | null
  /** What the learner wrote for this task before they began it anew, the latest first. */
  earlier: LetterView[]
  first: LetterView | null
  /** The task can't be begun anew any more. */
  isRetired: boolean
  mode: null | SubmissionMode
  /** Only once there is nothing left to write. */
  model: { explanation: ExamExplanation | null; text: string } | null
  second: LetterView | null
  /** Under exam conditions, while the letter is being written. */
  secondsLeft: null | number
  task: { id: number; points: string[]; situation: string; topic: ExamTopic; topicIdea?: null | string }
  /** The published A2 and B1 grammar topics a correction can be about; empty when no correction shown may get one. */
  topics: { id: number; name: string }[]
}

/** What the sheet for a person shows of a letter (#157). Whether the grade is on it is the learner's choice. */
export interface LetterSheet {
  grade: Grade | null
  task: { points: string[]; situation: string }
  text: string
}

/** A letter on its way from the browser. */
export interface SentLetter {
  /** The revision it builds on. With another one in the database, nothing is stored. */
  base: string
  id: number
  letter: Letter
  /** The name of the new one, made up by the window; the same text keeps it when it is sent again. */
  revision: string
}

/** `closed`: there is no such draft (any more). */
/** `not-taken`: the server can't store this text as it is (`parseSent`), however often it is sent. */
export type SaveResult = { kind: 'closed' | 'not-taken' | 'other-copy' | 'saved' }
/** `unchanged`: the second version says the same as the first. */
export type HandInResult = { kind: 'closed' | 'handed-in' | 'not-taken' | 'other-copy' | 'unchanged' }

/** Whether the learner can have letters graded; `ask`: once they agree that these go to the provider. */
export type GradingOffer = { kind: 'agreed' | 'ask'; provider: string } | { kind: 'unavailable' }

/** What the page of a letter asks the server for. `account` is the one the page was made for. */
export type WritingRequest = { account: number } & (
  | { letter: number; task: number; what: 'grade-again' }
  | { correction: number; letter: number; task: number; topic: null | number; what: 'practise' }
  | { correction: number; letter: number; task: number; what: 'take-back' }
  | { mode: string; task: number; what: 'begin' }
  | { letter: number; task: number; what: 'by-hand' }
  | { photo: number; task: number; what: 'remove-photo' }
  | { letter: number; task: number; what: 'read-photos' }
  | { letter: number; task: number; what: 'type-itself' }
  | { entered: unknown; letter: number; task: number; what: 'person-points' }
  | { provider: string; what: 'agree' }
  | { sent: SentLetter; task: number; what: 'hand-in' }
  | { sent: SentLetter; what: 'save' }
  | { task: number; what: 'begin-second' | 'read' }
)

/** Why the server does nothing for whoever asks. `other-account`: somebody else has signed in in this browser since. */
export type { RefusedWhy } from '../page-requests'
