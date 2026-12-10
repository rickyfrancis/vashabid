import { searchKeysOfSentence } from '@/features/token-links'
import { storedFormLookupForKeys } from '@/features/token-links/stored-form-lookup'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { exerciseText, exerciseWordIds } from './exercise-words'
import type { GrammarExerciseViewModel } from './view-model'

/** The words each of a topic page's exercises uses, by exercise id. */
export type ExerciseWordsPort = (exercises: readonly GrammarExerciseViewModel[]) => Promise<Map<number, number[]>>

/**
 * Links a topic page's exercises against the stored words: one form lookup
 * (two queries) for all of them, then the token linker per exercise.
 */
export const exerciseWordsOf: ExerciseWordsPort = async (exercises) => {
  if (exercises.length === 0) return new Map()
  const keys = [...new Set(exercises.flatMap((exercise) => searchKeysOfSentence(exerciseText(exercise))))]
  const lookup = await storedFormLookupForKeys(await getPayloadClient(), keys)
  return exerciseWordIds(exercises, lookup)
}
