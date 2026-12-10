import { promptTokens } from './model'
import type { GrammarExerciseAnswerViewModel, GrammarExerciseViewModel } from './view-model'

/**
 * The learner's answer as given: what was written or placed in each blank
 * (fill-in, drag text), the option chosen (multiple choice), or the places of
 * the prompt's words marked (mark words).
 */
export type GivenAnswer = { blanks: (null | string)[] } | { choice: string } | { marked: number[] }

/**
 * What the player reports once a learner has answered an exercise, for the
 * grammar path (#39) to keep. The answer given goes with it: the server grades
 * it again with `gradeExercise` and keeps its own verdict, never the browser's.
 */
export type ExerciseResult =
  | {
      correct: boolean
      exerciseId: number
      given: GivenAnswer
      grading: 'exact'
      /** Each blank, the choice, or each word to mark (marked or not); a wrong mark makes `correct` false. */
      items: boolean[]
    }
  | { exerciseId: number; given: GivenAnswer; grading: 'model-answer' }

/** What grading an exercise needs. */
export type GradableExercise = Pick<GrammarExerciseViewModel, 'answers' | 'exerciseType' | 'grading' | 'id' | 'prompt'>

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

export type MarkedWordVerdict = 'missed' | 'right' | 'wrong'

/**
 * The places of the words to mark that agree best with the learner's marks.
 * Wörter lists the words in the prompt's order but not where they are, so a
 * word that occurs twice can be either occurrence, as long as the order
 * holds: among the alignments of the answers to the prompt's words, the one
 * that keeps most of the learner's marks. Each target is any of its accepted
 * words (the answer or an alternative). `null` when there is none.
 */
function bestAlignment(
  words: readonly string[],
  targets: readonly (readonly string[])[],
  marked: ReadonlySet<number>,
): null | number[] {
  const n = words.length
  const m = targets.length
  // best[j][i]: most marks kept placing targets j.. within words i..; -1 when impossible.
  const best = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(-1))
  for (let i = 0; i <= n; i++) best[m][i] = 0
  for (let j = m - 1; j >= 0; j--) {
    for (let i = n - 1; i >= 0; i--) {
      const skip = best[j][i + 1]
      const take = targets[j].includes(words[i]) && best[j + 1][i + 1] >= 0 ? best[j + 1][i + 1] + (marked.has(i) ? 1 : 0) : -1
      best[j][i] = Math.max(skip, take)
    }
  }
  if (best[0][0] < 0) return null
  const places: number[] = []
  for (let j = 0, i = 0; j < m; i++) {
    const take = targets[j].includes(words[i]) && best[j + 1][i + 1] >= 0 ? best[j + 1][i + 1] + (marked.has(i) ? 1 : 0) : -1
    if (take >= 0 && take === best[j][i]) {
      places.push(i)
      j++
    }
  }
  return places
}

/**
 * Mark words: each word of the prompt is right (marked, and to be marked),
 * wrong (marked, but not to be), missed (to be marked, but not); other words are left out.
 * The exercise is right when nothing is wrong or missed.
 */
export function gradeMarkedWords(
  prompt: string,
  answers: readonly GrammarExerciseAnswerViewModel[],
  marked: ReadonlySet<number>,
): { correct: boolean; items: boolean[]; verdicts: Map<number, MarkedWordVerdict> } {
  const words = promptTokens(prompt).flatMap((token) => (token.kind === 'word' ? [token.text] : []))
  const targets = bestAlignment(words, answers.map(({ accepted }) => accepted), marked) ?? []
  const targetSet = new Set(targets)
  const verdicts = new Map<number, MarkedWordVerdict>()
  for (const index of marked) verdicts.set(index, targetSet.has(index) ? 'right' : 'wrong')
  for (const index of targets) if (!marked.has(index)) verdicts.set(index, 'missed')
  const items = targets.map((index) => marked.has(index))
  const correct = items.length > 0 && items.every(Boolean) && ![...verdicts.values()].includes('wrong')
  return { correct, items, verdicts }
}

/**
 * An exercise graded from the answer given, in the player and again on the
 * server: the same verdicts the player shows. Null when the answer does not
 * fit the exercise (another kind of answer, or another number of blanks).
 */
export function gradeExercise(exercise: GradableExercise, given: GivenAnswer): ExerciseResult | null {
  const exerciseId = exercise.id
  switch (exercise.exerciseType) {
    case 'fill-in':
    case 'drag-text': {
      if (!('blanks' in given) || given.blanks.length !== exercise.answers.length) return null
      if (exercise.grading === 'model-answer') return { exerciseId, given, grading: 'model-answer' }
      const items = gradeBlanks(given.blanks, exercise.answers)
      return { correct: items.every(Boolean), exerciseId, given, grading: 'exact', items }
    }
    case 'multiple-choice': {
      if (!('choice' in given)) return null
      const right = exercise.answers.length > 0 && isAccepted(given.choice, exercise.answers[0])
      return { correct: right, exerciseId, given, grading: 'exact', items: [right] }
    }
    case 'mark-words': {
      if (!('marked' in given)) return null
      const { correct, items } = gradeMarkedWords(exercise.prompt, exercise.answers, new Set(given.marked))
      return { correct, exerciseId, given, grading: 'exact', items }
    }
  }
}

/**
 * The most characters a blank takes: the player's inputs stop there, and the
 * server keeps nothing longer (one limit for both, so an answer the player
 * takes is never refused).
 */
export const MAX_ANSWER_LENGTH = 200

/** No exercise has more blanks or words to mark than this. */
const MAX_PARTS = 500

const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= MAX_ANSWER_LENGTH

/** An answer as the browser sent it, checked for shape and size; null when it is not one. */
export function parseGivenAnswer(value: unknown): GivenAnswer | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const keys = Object.keys(value)
  if (keys.length !== 1) return null
  const record = value as Record<string, unknown>

  if ('blanks' in record) {
    const blanks = record.blanks
    if (!Array.isArray(blanks) || blanks.length > MAX_PARTS) return null
    return blanks.every((blank) => blank === null || isText(blank)) ? { blanks: [...blanks] as (null | string)[] } : null
  }
  if ('choice' in record) return isText(record.choice) ? { choice: record.choice } : null
  if ('marked' in record) {
    const marked = record.marked
    if (!Array.isArray(marked) || marked.length > MAX_PARTS) return null
    if (!marked.every((index) => Number.isInteger(index) && index >= 0 && index < 10_000)) return null
    return { marked: [...new Set(marked as number[])] }
  }
  return null
}
