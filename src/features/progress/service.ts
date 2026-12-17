import type { CefrLevelShare } from '@/features/learning/cefr-shares'
import type { Coverage } from '@/features/learning/coverage'
import type { LearnerState, LearningEngine } from '@/features/learning/engine'
import type { GrammarPathEngine } from '@/features/learning/grammar-path'
import type { BatchProgress, LearnerContext } from '@/features/learning/types'
import type { VocabularyByStage } from '@/features/learning/vocabulary-stages'
import { countComprehensibleSentences, type ComprehensibleCounts } from './comprehensible-count'
import { daysBefore, lastDays, reviewsPerDay, streakOf, utcDay, type Day, type ReviewDay } from './review-days'
import { SnapshotKeeper } from './snapshot-keeper'
import type { ProgressSnapshot, ProgressSnapshotPort, ReviewDaysPort, SentenceIndexPort, ShadowedDay, ShadowedDaysPort } from './types'

/** Days of reviews, and of shadowing, the progress view shows. */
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
  /** Sentences shadowed (#87): a figure of its own, no part of the reviews or the streak. */
  shadowing: { days: ShadowedDay[]; total: number }
  today: Day
  vocabulary: VocabularyByStage & { total: number }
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

/** Sentences shadowed on each of the last `REVIEW_DAYS` days; a day without any has 0. */
function shadowingOf(shadowed: readonly ShadowedDay[], now: Date): ProgressView['shadowing'] {
  const sentences = new Map(shadowed.map((day) => [day.day, day.sentences]))
  const days = lastDays(now, REVIEW_DAYS).map((day) => ({ day, sentences: sentences.get(day) ?? 0 }))
  return { days, total: days.reduce((sum, day) => sum + day.sentences, 0) }
}

/**
 * The progress view (#40) for one signed-in learner. Loading it keeps the
 * day's progress snapshot (`SnapshotKeeper`), so today is always in the
 * history, and shows the state that snapshot was made from.
 */
export class ProgressService {
  constructor(
    private readonly ports: {
      engine: LearningEngine
      grammar: GrammarPathEngine
      reviewDays: ReviewDaysPort
      sentences: SentenceIndexPort
      shadowedDays: ShadowedDaysPort
      snapshots: ProgressSnapshotPort
    },
  ) {}

  async getProgress(learner: Learner, now: Date): Promise<ProgressView> {
    const keeper = new SnapshotKeeper(this.ports)
    const pending = await keeper.begin(learner, now)
    const state = await keeper.keep(pending, await this.ports.engine.load(learner))

    const firstDay = daysBefore(utcDay(now), HISTORY_DAYS - 1)
    const [grammar, sentences, reviewDays, shadowedDays, snapshots, carried] = await Promise.all([
      this.ports.grammar.load(state),
      this.ports.sentences.findSentences(),
      this.ports.reviewDays.findReviewDays(learner.id),
      this.ports.shadowedDays.findShadowedDays(learner.id, daysBefore(utcDay(now), REVIEW_DAYS - 1)),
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
      shadowing: shadowingOf(shadowedDays, now),
      today: utcDay(now),
      vocabulary: {
        ...vocabulary,
        total: vocabulary.known + vocabulary.learning + vocabulary.learnt,
      },
    }
  }
}
