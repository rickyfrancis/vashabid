import type { ExerciseAnswer, ExerciseGrading, ExerciseType } from '@/features/grammar/exercises/model'
import type { CefrLevel } from '@/lib/content/cefr'

/** A grammar exercise as the Wörter import writes it. */
export interface PreparedGrammarExercise {
  /** Each blank's answer with its alternatives (see `ExerciseAnswer`). */
  answers: ExerciseAnswer[]
  cefrLevel: CefrLevel | null
  exerciseType: ExerciseType
  grading: ExerciseGrading
  hint: null | string
  /** Wörter's set id and the exercise's position in it (`cas_03_01_fib:0`). */
  importKey: string
  instructions: null | string
  /** A word bank (fill-in), the choices (multiple choice), the words to drag (drag text). */
  options: string[]
  /** Place among its topic's exercises: sets in Wörter's order, then position in the set. */
  order: number
  prompt: string
  /** Wörter's set id: the exercises practised together. */
  set: string
  /** Import key (Wörter's topic id) of the grammar topic it practises. */
  topic: string
}

export function grammarExerciseImportKey(set: string, position: number): string {
  return `${set}:${position}`
}
