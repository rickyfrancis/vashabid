import type { LearnerId } from '@/features/learning/types'
import type { Day } from '@/features/progress/review-days'
import type { SentenceRecording } from '@/features/recordings/sentence-recording'
import type { WordSupportViewModel } from '@/features/words/types'
import type { RecordedSentence, SentenceRef } from './choice'
import type { ShadowingRating } from './ratings'

/** A sentence of a session, as the page shows and plays it. */
export interface ShadowingSentence extends Pick<SentenceRecording, 'recordingCredit'> {
  germanSentence: string
  recordingUrl: string
  ref: SentenceRef
  /** Shown when the learner asks for it. */
  translation: WordSupportViewModel
}

/** Some sentences to shadow, and whether there are more after them. */
export interface ShadowingSentences {
  more: boolean
  sentences: ShadowingSentence[]
}

/** What the shadowing page shows. */
export interface ShadowingPage extends ShadowingSentences {
  /** Where to read, while there is nothing to shadow. */
  readingHref: string
  signedIn: boolean
}

/** The content a session is chosen from: published, active sentences with a recording. */
export interface ShadowingSentencesPort {
  findByRefs(refs: readonly SentenceRef[]): Promise<ShadowingSentence[]>
  /** The words "hide vulgar and offensive words" hides. */
  findHiddenWords(): Promise<ReadonlySet<number>>
  findRecorded(): Promise<RecordedSentence[]>
}

/** A sentence by its identity, and the UTC day it was shadowed on. */
export interface ShadowedSentence {
  day: Day
  sentence: string
}

/** A learner's shadowed sentences, one per sentence and day. */
export interface ShadowedSentencesPort {
  /** The last day the learner shadowed each sentence. */
  findLastDays(learnerId: LearnerId): Promise<Map<string, Day>>
  /** Rates a record of the learner's, of whatever day; false, and nothing is made, when they have no such record. */
  rate(learnerId: LearnerId, record: number, rating: ShadowingRating): Promise<boolean>
  /** Keeps the day's one record and answers its id; without a rating the one it has stays. */
  save(learnerId: LearnerId, shadowed: ShadowedSentence, rating: null | ShadowingRating): Promise<number>
}

/** The record something is kept in. `visitor`: nothing was kept, also for a learner whose session has ended. */
export type KeepOutcome = 'error' | 'visitor' | { record: number }
