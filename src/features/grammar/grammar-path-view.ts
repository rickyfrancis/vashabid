import type { Example } from '@payload-types'

import type { GrammarPathState, GrammarTopicMark, TopicProgress } from '@/features/learning/grammar-path'
import type { GrammarExerciseSetViewModel, GrammarExerciseViewModel } from './exercises/view-model'

/** What a grammar page asks the grammar path (the learner's or visitor's `GrammarPathState`). */
export type GrammarPathLens = Pick<
  GrammarPathState,
  'isDoneByExercises' | 'isMarkedDone' | 'isReady' | 'markOf' | 'progressOf' | 'resultOf' | 'withinVocabularyFirst'
>

/** An exercise's latest result, as the player shows it. */
export type LastExerciseResult = 'answered' | 'right' | 'wrong'

/** How the learner (or visitor) stands on a topic, with the grammar path on. */
export interface GrammarPathTopicViewModel {
  /** Every exercise answered and at least 80% of the exact-graded ones right. */
  doneByExercises: boolean
  /** Each answered exercise's latest result, by exercise id. */
  lastResults: Record<number, LastExerciseResult>
  mark: GrammarTopicMark
  /** The learner marked it done. */
  markedDone: boolean
  /** Null for a visitor, whose results are not kept. */
  progress: TopicProgress | null
  /** A ready topic, whether or not it is done. */
  ready: boolean
}

export function toGrammarPathTopic(
  path: GrammarPathLens,
  topicId: number,
  sets: readonly GrammarExerciseSetViewModel[],
): GrammarPathTopicViewModel {
  const lastResults: Record<number, LastExerciseResult> = {}
  for (const exercise of sets.flatMap((set) => set.exercises)) {
    const result = path.resultOf(exercise.id)
    if (result) lastResults[exercise.id] = result.correct === null ? 'answered' : result.correct ? 'right' : 'wrong'
  }
  return {
    doneByExercises: path.isDoneByExercises(topicId),
    lastResults,
    mark: path.markOf(topicId),
    markedDone: path.isMarkedDone(topicId),
    progress: path.progressOf(topicId),
    ready: path.isReady(topicId),
  }
}

/** The words a sentence's token links point at (unlinked tokens as null). */
export function sentenceWordIds(example: Pick<Example, 'tokenLinks'>): (number | null)[] {
  return (example.tokenLinks ?? []).map((token) => (typeof token.word === 'number' ? token.word : null))
}

/**
 * A topic's exercise sets with those within the vocabulary first: sets
 * whose exercises all are come first, and within each set its exercises
 * that are; otherwise in Wörter's order. Sets stay whole, since their
 * exercises are practised together.
 */
export function arrangeExerciseSets(
  path: GrammarPathLens,
  sets: readonly GrammarExerciseSetViewModel[],
  wordIds: ReadonlyMap<number, readonly number[]>,
): GrammarExerciseSetViewModel[] {
  const wordsOf = (exercise: GrammarExerciseViewModel) => wordIds.get(exercise.id) ?? []
  const arranged = sets.map((set) => ({ ...set, exercises: path.withinVocabularyFirst(set.exercises, wordsOf) }))
  return path.withinVocabularyFirst(arranged, (set) => set.exercises.flatMap(wordsOf))
}
