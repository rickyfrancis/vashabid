import type { CefrLevelShare } from '@/features/learning/cefr-shares'
import type { Coverage } from '@/features/learning/coverage'
import type { LearnerState, LearningEngine } from '@/features/learning/engine'
import type { GrammarPathEngine } from '@/features/learning/grammar-path'
import type { BatchProgress, LearnerContext } from '@/features/learning/types'
import type { VocabularyByStage } from '@/features/learning/vocabulary-stages'
import { countComprehensibleSentences, type ComprehensibleCounts } from './comprehensible-count'
import { daysBefore, lastDays, reviewsPerDay, streakOf, utcDay, type Day, type ReviewDay } from './review-days'
import type { ProgressSnapshot, ProgressSnapshotPort, ReviewDaysPort, SentenceIndexPort } from './types'

/** Days of reviews the progress view shows. */
export const REVIEW_DAYS = 30
/** Days of coverage history the progress view shows. */
export const HISTORY_DAYS = 90

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** Coverage on each day of the history: the day's snapshot, or the last one before it; null before the first. */
export interface CoverageHistory {
  days: { coverage: Coverage | null; day: Day }[]
  /** The snapshots kept within the history's days, newest first (the history as a table). */
  snapshots: ProgressSnapshot[]
}

/** Everything the progress view shows (#40), each figure from the learning engine or its ports. */
export interface ProgressView {
  batches: BatchProgress[]
  cefrLevels: CefrLevelShare[]
  comprehensible: ComprehensibleCounts
  /** Null while coverage tracking is off. */
  coverage: Coverage | null
  /** Null while coverage tracking is off. */
  coverageHistory: CoverageHistory | null
  grammar: { done: number; ready: number; topics: number }
  reviews: { days: ReviewDay[]; streak: number; total: number }
  today: Day
  vocabulary: VocabularyByStage & { total: number }
}

/** The day's progress snapshot of a learner's state, read at `capturedAt` (its day is that time's UTC day). */
export function snapshotOf(state: LearnerState, capturedAt: Date): ProgressSnapshot {
  const { known, learning, learnt } = state.vocabularyByStage()
  return {
    capturedAt,
    coverage: state.coverage() ?? { learnt: { spoken: 0, written: 0 }, seen: { spoken: 0, written: 0 } },
    day: utcDay(capturedAt),
    vocabulary: { known, learning, learnt },
  }
}

/**
 * The batches worth showing: every batch with a word in the vocabulary, and
 * the current batch, in batch order. A batch the learner hasn't reached is
 * left out (Wörter has about 150).
 */
function shownBatches(state: LearnerState): BatchProgress[] {
  const current = state.currentBatch()
  return (state.batchProgress() ?? []).filter((batch) => batch.inVocabulary > 0 || batch.batch === current)
}

/**
 * The coverage history: each of the last `HISTORY_DAYS` days with the
 * coverage of its snapshot, carried forward over the days without one (a day
 * without activity has no snapshot); the last snapshot before the first day
 * starts it off.
 */
function coverageHistoryOf(
  carried: null | ProgressSnapshot,
  snapshots: readonly ProgressSnapshot[],
  now: Date,
): CoverageHistory {
  const byDay = new Map(snapshots.map((snapshot) => [snapshot.day, snapshot]))
  let coverage = carried?.coverage ?? null
  const days = lastDays(now, HISTORY_DAYS).map((day) => {
    coverage = byDay.get(day)?.coverage ?? coverage
    return { coverage, day }
  })
  return { days, snapshots: [...snapshots].sort((a, b) => b.day.localeCompare(a.day)) }
}

/**
 * The progress view (#40) for one signed-in learner. Loading it keeps the
 * day's progress snapshot, so today is always in the history.
 */
export class ProgressService {
  constructor(
    private readonly ports: {
      engine: LearningEngine
      grammar: GrammarPathEngine
      reviewDays: ReviewDaysPort
      sentences: SentenceIndexPort
      snapshots: ProgressSnapshotPort
    },
  ) {}

  /**
   * Keeps the learner's snapshot of the day from a state read at
   * `capturedAt`: made the first time, replaced by later captures, never by
   * an earlier one saved late.
   */
  async recordSnapshot(state: LearnerState, capturedAt: Date): Promise<void> {
    if (state.learner.kind !== 'learner') return
    await this.ports.snapshots.save(state.learner.id, snapshotOf(state, capturedAt))
  }

  /** The progress view; `now` is taken before the learner's state is read, so it is the snapshot's capture time. */
  async getProgress(learner: Learner, now: Date): Promise<ProgressView> {
    const state = await this.ports.engine.load(learner)
    await this.recordSnapshot(state, now)

    const firstDay = daysBefore(utcDay(now), HISTORY_DAYS - 1)
    const [grammar, sentences, reviewDays, snapshots, carried] = await Promise.all([
      this.ports.grammar.load(state),
      this.ports.sentences.findSentences(),
      this.ports.reviewDays.findReviewDays(learner.id),
      this.ports.snapshots.findSince(learner.id, firstDay),
      this.ports.snapshots.findLatestBefore(learner.id, firstDay),
    ])

    const vocabulary = state.vocabularyByStage()
    const days = reviewsPerDay(reviewDays, now, REVIEW_DAYS)
    const tracking = learner.options.coverageTracking
    return {
      batches: shownBatches(state),
      cefrLevels: state.cefrLevelShares(),
      comprehensible: countComprehensibleSentences(sentences, state.knownWordIds()),
      coverage: tracking ? state.coverage() : null,
      coverageHistory: tracking ? coverageHistoryOf(carried, snapshots, now) : null,
      grammar: grammar.topicCounts(),
      reviews: {
        days,
        streak: streakOf(reviewDays, now),
        total: days.reduce((sum, day) => sum + day.reviews, 0),
      },
      today: utcDay(now),
      vocabulary: {
        ...vocabulary,
        total: vocabulary.known + vocabulary.learning + vocabulary.learnt,
      },
    }
  }
}
