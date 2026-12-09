import { linkSentence, type FormLookup } from '@/features/token-links'
import { promptParts } from './model'
import type { GrammarExerciseViewModel } from './view-model'

/**
 * An exercise as the sentence it practises: its prompt with each blank
 * filled by its answer (a fill-in, a drag text, a multiple choice with a
 * blank), or the prompt as it is (mark words). Options that are not the
 * answer are left out: the learner reads them, but the sentence doesn't use them.
 */
export function exerciseText(exercise: Pick<GrammarExerciseViewModel, 'answers' | 'exerciseType' | 'prompt'>): string {
  if (exercise.exerciseType === 'mark-words') return exercise.prompt
  return promptParts(exercise.prompt)
    .map((part) => (part.kind === 'text' ? part.text : (exercise.answers[part.index]?.accepted[0] ?? '')))
    .join('')
}

/**
 * The words each exercise uses, by linking its text (#24's token linker):
 * the list words its tokens link to, in order and once each. Unlinked
 * tokens (names, numbers, words Wörter lacks) are left out, as in a
 * sentence's token links. Exercises store no token links, so the grammar
 * path links them when a topic page is read.
 */
export function exerciseWordIds<Ref>(
  exercises: readonly Pick<GrammarExerciseViewModel, 'answers' | 'exerciseType' | 'id' | 'prompt'>[],
  lookup: FormLookup<Ref>,
): Map<number, Ref[]> {
  return new Map(
    exercises.map((exercise) => {
      const refs = linkSentence(exerciseText(exercise), lookup).flatMap((token) => (token.word ? [token.word.ref] : []))
      return [exercise.id, [...new Set(refs)]]
    }),
  )
}
