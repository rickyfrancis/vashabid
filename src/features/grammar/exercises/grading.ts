import { promptTokens } from './model'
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
