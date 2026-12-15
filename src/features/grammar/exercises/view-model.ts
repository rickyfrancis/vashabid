import type { GrammarExercise } from '@payload-types'

import { toExerciseCredit, type ExerciseCredit } from '@/features/credits/view-model'
import type { CefrLevel } from '@/lib/content/cefr'
import { exerciseProblems, type ExerciseGrading, type ExerciseType } from './model'

/** One blank (or choice, or word to mark): what counts as right, the answer first. */
export interface GrammarExerciseAnswerViewModel {
  accepted: string[]
}

/** An exercise as the player plays it. */
export interface GrammarExerciseViewModel {
  answers: GrammarExerciseAnswerViewModel[]
  cefrLevel: CefrLevel | null
  /** Who wrote it (#97); null for an exercise of our own. */
  credit: ExerciseCredit | null
  exerciseType: ExerciseType
  grading: ExerciseGrading
  hint: null | string
  id: number
  instructions: null | string
  options: string[]
  prompt: string
}

/** A topic's exercises practised together, in their order. */
export interface GrammarExerciseSetViewModel {
  exercises: GrammarExerciseViewModel[]
  set: string
}

function text(value: null | string | undefined): string {
  return value?.trim() ?? ''
}

/** A stored exercise as the player plays it; null when it cannot be played. */
export function toPlayableExercise(exercise: GrammarExercise): GrammarExerciseViewModel | null {
  const answers = (exercise.answers ?? []).map((row) => ({
    alternatives: (row.alternatives ?? []).map((entry) => text(entry.alternative)).filter(Boolean),
    answer: text(row.answer),
  }))
  const options = (exercise.options ?? []).map((row) => text(row.option)).filter(Boolean)
  const prompt = text(exercise.prompt)
  const content = { answers, exerciseType: exercise.exerciseType, grading: exercise.grading, options, prompt }
  if (!prompt || answers.some((row) => !row.answer) || exerciseProblems(content).length > 0) return null

  return {
    answers: answers.map(({ alternatives, answer }) => ({ accepted: [answer, ...alternatives] })),
    cefrLevel: exercise.cefrLevel ?? null,
    credit: toExerciseCredit(exercise),
    exerciseType: exercise.exerciseType,
    grading: exercise.grading,
    hint: text(exercise.hint) || null,
    id: exercise.id,
    instructions: text(exercise.instructions) || null,
    options,
    prompt,
  }
}

/**
 * A topic's published exercises for the player, set by set in their order.
 * An exercise that cannot be played (a draft saved without validation and
 * then published) is left out.
 */
export function toGrammarExerciseSets(exercises: readonly GrammarExercise[]): GrammarExerciseSetViewModel[] {
  const sets: GrammarExerciseSetViewModel[] = []
  for (const exercise of [...exercises].sort((a, b) => a.order - b.order)) {
    const playable = toPlayableExercise(exercise)
    if (!playable) continue
    const last = sets.at(-1)
    if (last?.set === exercise.set) last.exercises.push(playable)
    else sets.push({ exercises: [playable], set: exercise.set })
  }
  return sets
}
