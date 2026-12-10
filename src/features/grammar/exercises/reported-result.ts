import type { ExerciseResult, GivenAnswer } from './grading'

/**
 * What the topic page sends to be kept for the learner: the exercise, the
 * answer given (not the browser's verdict: the server grades it again) and
 * the answer's attempt id, the same with every save of it.
 */
export function reportedResultOf(
  result: ExerciseResult,
  attemptId: string,
): { attemptId: string; exerciseId: number; given: GivenAnswer } {
  return { attemptId, exerciseId: result.exerciseId, given: result.given }
}

/**
 * A new attempt id: a random UUID (v4). `crypto.randomUUID` needs a secure
 * page (HTTPS or localhost); elsewhere it is made from `getRandomValues`.
 */
export function newAttemptId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
