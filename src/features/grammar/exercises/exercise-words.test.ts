// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { formLookupOf, type LinkableWordSource } from '@/features/token-links'
import { exerciseText, exerciseWordIds } from './exercise-words'
import type { GrammarExerciseViewModel } from './view-model'

const words: (LinkableWordSource & { ref: number })[] = [
  { batch: 1, headword: 'ich', lemma: 'ich', rank: 1, ref: 1, wordType: 'pronoun' },
  { batch: 1, headword: 'sein', lemma: 'sein', rank: 2, ref: 2, verb: { present3sg: 'ist' }, wordType: 'verb' },
  { batch: 1, headword: 'müde', lemma: 'müde', rank: 3, ref: 3, wordType: 'adjective' },
  { batch: 1, headword: 'er', lemma: 'er', rank: 4, ref: 4, wordType: 'pronoun' },
]

function exercise(overrides: Partial<GrammarExerciseViewModel>): GrammarExerciseViewModel {
  return {
    answers: [],
    cefrLevel: null,
  credit: null,
    exerciseType: 'fill-in',
    grading: 'exact',
    hint: null,
    id: 1,
    instructions: null,
    options: [],
    prompt: '',
    ...overrides,
  }
}

describe('the words an exercise uses', () => {
  test('a fill-in or drag text reads as its prompt with each blank filled by its answer', () => {
    const fillIn = exercise({ answers: [{ accepted: ['ist', 'war'] }, { accepted: ['müde'] }], prompt: 'Er ___ sehr ____.' })

    expect(exerciseText(fillIn)).toBe('Er ist sehr müde.')
  })

  test('a multiple choice or mark words reads as its prompt, with a blank filled by the answer', () => {
    expect(exerciseText(exercise({ answers: [{ accepted: ['ist'] }], exerciseType: 'multiple-choice', options: ['ist', 'bin'], prompt: 'Er ___ müde.' }))).toBe('Er ist müde.')
    expect(exerciseText(exercise({ answers: [{ accepted: ['ist'] }], exerciseType: 'mark-words', prompt: 'Ich bin müde, er ist müde.' }))).toBe(
      'Ich bin müde, er ist müde.',
    )
  })

  test('are the list words its text links to; unlinked words are left out', () => {
    const lookup = formLookupOf(words)
    const exercises = [
      exercise({ answers: [{ accepted: ['ist'] }], id: 7, prompt: 'Er ___ Paul.' }),
      exercise({ answers: [], exerciseType: 'mark-words', id: 8, prompt: 'Ich bin müde.' }),
    ]

    expect(exerciseWordIds(exercises, lookup)).toEqual(
      new Map([
        [7, [4, 2]],
        [8, [1, 3]],
      ]),
    )
  })
})
