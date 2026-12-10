import type { ExerciseResult, GivenAnswer } from './grading'

/**
 * What the topic page sends to be kept for the learner: the exercise and the
 * answer given, not the browser's verdict (the server grades it again).
 */
export function reportedResultOf(result: ExerciseResult): { exerciseId: number; given: GivenAnswer } {
  return { exerciseId: result.exerciseId, given: result.given }
}
