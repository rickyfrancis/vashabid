import { markedWordIndexes } from './model'
import type { GrammarExerciseAnswerViewModel } from './view-model'

/**
 * What the player reports once a learner has answered an exercise, for the
 * grammar path (#39) to keep: per-learner results are not stored yet.
 */
export type ExerciseResult =
  | {
      correct: boolean
      exerciseId: number
      grading: 'exact'
      /** Each blank, the choice, or each word to mark (marked or not); a wrong mark makes `correct` false. */
      items: boolean[]
    }
  | { exerciseId: number; grading: 'model-answer' }

/** Exact grading: trimmed, then exactly as written (case and umlauts matter), against every accepted answer. */
export function isAccepted(given: null | string | undefined, answer: GrammarExerciseAnswerViewModel): boolean {
  const value = given?.trim() ?? ''
  return value.length > 0 && answer.accepted.includes(value)
}

/** One verdict per blank. */
export function gradeBlanks(
  given: readonly (null | string | undefined)[],
  answers: readonly GrammarExerciseAnswerViewModel[],
): boolean[] {
  return answers.map((answer, index) => isAccepted(given[index], answer))
}

export type MarkedWordVerdict = 'missed' | 'right' | 'unmarked' | 'wrong'

/**
 * Mark words: each word of the prompt is right (marked, and to be marked),
 * wrong (marked, but not to be), missed (to be marked, but not) or unmarked.
 * The exercise is right when nothing is wrong or missed.
 */
export function gradeMarkedWords(
  prompt: string,
  answers: readonly GrammarExerciseAnswerViewModel[],
  marked: ReadonlySet<number>,
): { correct: boolean; items: boolean[]; verdicts: Map<number, MarkedWordVerdict> } {
  const targets = markedWordIndexes(
    prompt,
    answers.map(({ accepted }) => ({ alternatives: [], answer: accepted[0] ?? '' })),
  ) ?? []
  const targetSet = new Set(targets)
  const verdicts = new Map<number, MarkedWordVerdict>()
  for (const index of marked) verdicts.set(index, targetSet.has(index) ? 'right' : 'wrong')
  for (const index of targets) if (!marked.has(index)) verdicts.set(index, 'missed')
  const items = targets.map((index) => marked.has(index))
  const correct = items.every(Boolean) && ![...verdicts.values()].includes('wrong')
  return { correct, items, verdicts }
}
