import type { Coverage } from '@/features/learning/coverage'
import type { LearnerId } from '@/features/learning/types'
import type { VocabularyByStage } from '@/features/learning/vocabulary-stages'
import type { JudgedSentence } from './comprehensible-count'
import type { Day, ReviewDay } from './review-days'

/** Every example and reading sentence that can be judged (it has token links). */
export interface SentenceIndexPort {
  findSentences(): Promise<JudgedSentence[]>
}

/** A learner's review log (#37), counted per UTC day. */
export interface ReviewDaysPort {
  /** Every day on which the learner answered at least one review card, with how many. */
  findReviewDays(learnerId: LearnerId): Promise<ReviewDay[]>
}

/**
 * A learner's progress snapshot of one day (the coverage history, #40): the
 * latest coverage and vocabulary of that day.
 */
export interface ProgressSnapshot {
  /**
   * When the learner's state it was taken from was read. Of two snapshots of
   * a day, the one captured later is kept, whichever is saved last: a
   * request's deferred write must not replace a newer one.
   */
  capturedAt: Date
  coverage: Coverage
  day: Day
  vocabulary: Omit<VocabularyByStage, 'retired'>
}

/** The learner's daily progress snapshots. */
export interface ProgressSnapshotPort {
  /**
   * Keeps the snapshot as the learner's one row of its day: made the first
   * time, replaced by a snapshot captured at the same time or later, never
   * by an older one.
   */
  save(learnerId: LearnerId, snapshot: ProgressSnapshot): Promise<void>
  /** The learner's snapshots from `since` on, oldest first. */
  findSince(learnerId: LearnerId, since: Day): Promise<ProgressSnapshot[]>
  /** The learner's latest snapshot before `day`, or null (carried forward into the history). */
  findLatestBefore(learnerId: LearnerId, day: Day): Promise<null | ProgressSnapshot>
}
