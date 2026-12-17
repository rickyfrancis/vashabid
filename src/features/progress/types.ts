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

/** How many sentences a learner shadowed (#87) on one day. */
export interface ShadowedDay {
  day: Day
  sentences: number
}

/** A learner's shadowed sentences, counted per UTC day. */
export interface ShadowedDaysPort {
  /** Every day from `since` on with a shadowed sentence, oldest first. */
  findShadowedDays(learnerId: LearnerId, since: Day): Promise<ShadowedDay[]>
}

/**
 * A learner's progress snapshot of one day (the coverage history, #40): the
 * latest coverage and vocabulary of that day.
 */
export interface ProgressSnapshot {
  coverage: Coverage
  day: Day
  vocabulary: Omit<VocabularyByStage, 'retired'>
}

/** The learner's daily progress snapshots. */
/**
 * The version of a learner's snapshot row of a day, as the port reads it;
 * every write changes it. Null while the day has no row.
 */
export type SnapshotRevision = null | string

export interface ProgressSnapshotPort {
  /** The revision of the learner's row of `day` now. */
  revisionOf(learnerId: LearnerId, day: Day): Promise<SnapshotRevision>
  /**
   * Writes the snapshot as the learner's one row of its day, only if that
   * row is still at `revision` (made only if there is none, for null): true
   * if written, false if another write came first.
   */
  saveIfUnchanged(learnerId: LearnerId, snapshot: ProgressSnapshot, revision: SnapshotRevision): Promise<boolean>
  /** The learner's snapshots from `since` on, oldest first. */
  findSince(learnerId: LearnerId, since: Day): Promise<ProgressSnapshot[]>
  /** The learner's latest snapshot before `day`, or null (carried forward into the history). */
  findLatestBefore(learnerId: LearnerId, day: Day): Promise<null | ProgressSnapshot>
}
