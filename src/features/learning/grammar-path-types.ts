import type { ExerciseGrading } from '@/features/grammar/exercises/model'
import type { LearnerId, WordId } from './types'

export type TopicId = number | string
export type ExerciseId = number | string

/**
 * A sentence labelled with a grammar topic (its own grammar example, or a
 * word example Wörter finds the topic in, #31): the words its token links
 * point at (#24). Unlinked tokens (names, numbers, words Wörter lacks) are
 * left out, so they never decide anything.
 */
export interface IndexSentence {
  id: number | string
  wordIds: readonly WordId[]
}

/** One of a topic's published exercises, as the done rule reads it. */
export interface IndexExercise {
  grading: ExerciseGrading
  id: ExerciseId
}

/** What the grammar path reads of a published, active grammar topic. */
export interface GrammarIndexTopic {
  exercises: readonly IndexExercise[]
  /** Measured by Wörter: the first batch whose words cover the topic's sentences. */
  firstBatch: number | null
  id: TopicId
  /** The topics it builds on (published or not: the grammar path ignores those it doesn't know). */
  prerequisites: readonly TopicId[]
  sentences: readonly IndexSentence[]
}

/** The grammar side of the content index: every published, active topic. */
export interface GrammarIndexPort {
  findTopics(): Promise<GrammarIndexTopic[]>
}

/** A learner's latest result on one exercise. */
export interface StoredExerciseResult {
  /** When the latest attempt was answered. */
  answeredAt: Date
  /** How many times the learner has answered the exercise. */
  attempts: number
  /** Exact grading: every item right. Model answer: null (answered, not graded). */
  correct: boolean | null
  exerciseId: ExerciseId
  grading: ExerciseGrading
}

/** One attempt at an exercise, as the player reports it. */
/**
 * One answer to an exercise, with the id the player gave it when the learner
 * checked it: the same id with every save of that answer (Save again too),
 * so it is kept once.
 */
export type ExerciseAttempt = (
  | { correct: boolean; exerciseId: ExerciseId; grading: 'exact'; items: readonly boolean[] }
  | { exerciseId: ExerciseId; grading: 'model-answer' }
) & { attemptId: string }

/** A learner's grammar progress: exercise results and done marks, per learner. */
export interface GrammarProgressPort {
  findResults(learnerId: LearnerId): Promise<StoredExerciseResult[]>
  /** The topics the learner has marked done. */
  findDoneMarks(learnerId: LearnerId): Promise<TopicId[]>
  /**
   * Keeps the attempt once per attempt id, at `at` (the server's time of its
   * first receipt): it joins the history and becomes the exercise's latest
   * result. An attempt id already kept changes nothing, its time included.
   */
  saveAttempt(learnerId: LearnerId, attempt: ExerciseAttempt, at: Date): Promise<void>
  setDoneMark(learnerId: LearnerId, topicId: TopicId, done: boolean): Promise<void>
}
