import type { ExerciseResult, GivenAnswer } from './grading'

/**
 * What the topic page sends to be kept for the learner: the exercise, the
 * answer given and when (not the browser's verdict: the server grades it
 * again, and keeps the newest answer by when it was given).
 */
export function reportedResultOf(
  result: ExerciseResult,
  answeredAt: string,
): { answeredAt: string; exerciseId: number; given: GivenAnswer } {
  return { answeredAt, exerciseId: result.exerciseId, given: result.given }
}
