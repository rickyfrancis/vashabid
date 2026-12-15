import type { GrammarExercise } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { toGrammarExerciseSets } from './view-model'

const exercise = (overrides: Partial<GrammarExercise>): GrammarExercise =>
  ({
    _status: 'published',
    answers: [{ alternatives: [], answer: 'den', id: 'a1' }],
    cefrLevel: null,
    createdAt: '2026-11-28T10:00:00.000Z',
    exerciseType: 'fill-in',
    grading: 'exact',
    hint: null,
    id: 1,
    instructions: 'Fill in the article.',
    lifecycleStatus: 'active',
    options: [],
    order: 1,
    prompt: 'Ich sehe ___ Wolf.',
    set: 'cas_03_01_fib',
    topic: 3,
    updatedAt: '2026-11-28T10:00:00.000Z',
    ...overrides,
  }) as GrammarExercise

describe('toGrammarExerciseSets', () => {
  test('groups the exercises set by set in their order, with every accepted answer', () => {
    const sets = toGrammarExerciseSets([
      exercise({
        answers: [
          { alternatives: [], answer: 'den', id: 'a1' },
          { alternatives: [{ alternative: ' keinen ', id: 'b1' }], answer: 'einen', id: 'a2' },
        ],
        hint: 'Masculine nouns change.',
        id: 11,
        options: [{ id: 'o1', option: 'den' }, { id: 'o2', option: 'einen' }],
        order: 1,
        prompt: 'Ich sehe ___ Wolf und ___ Hund.',
      }),
      exercise({ id: 12, order: 2 }),
      exercise({
        exerciseType: 'multiple-choice',
        id: 13,
        instructions: null,
        options: [{ id: 'o1', option: 'der' }, { id: 'o2', option: 'den' }],
        order: 3,
        prompt: 'Ich habe __________ Termin vergessen.',
        set: 'cas_03_04_mcr',
      }),
    ])

    expect(sets).toEqual([
      {
        exercises: [
          {
            answers: [{ accepted: ['den'] }, { accepted: ['einen', 'keinen'] }],
            cefrLevel: null,
            credit: null,
            exerciseType: 'fill-in',
            grading: 'exact',
            hint: 'Masculine nouns change.',
            id: 11,
            instructions: 'Fill in the article.',
            options: ['den', 'einen'],
            prompt: 'Ich sehe ___ Wolf und ___ Hund.',
          },
          expect.objectContaining({ id: 12 }),
        ],
        set: 'cas_03_01_fib',
      },
      { exercises: [expect.objectContaining({ exerciseType: 'multiple-choice', id: 13 })], set: 'cas_03_04_mcr' },
    ])
  })

  test('sorts by order, whatever order the exercises come in', () => {
    const sets = toGrammarExerciseSets([
      exercise({ id: 2, order: 2, set: 'b' }),
      exercise({ id: 1, order: 1, set: 'a' }),
    ])

    expect(sets.map((set) => set.set)).toEqual(['a', 'b'])
  })

  test('leaves out an exercise that cannot be played (a draft saved without validation)', () => {
    const sets = toGrammarExerciseSets([
      exercise({ id: 1 }),
      exercise({ id: 2, order: 2, prompt: 'No blank here.' }),
    ])

    expect(sets.flatMap((set) => set.exercises.map((entry) => entry.id))).toEqual([1])
  })

  test('a topic without exercises has no sets', () => {
    expect(toGrammarExerciseSets([])).toEqual([])
  })

  test("carries an exercise's credit", () => {
    const [set] = toGrammarExerciseSets([
      exercise({ sourceAuthor: 'Karl Kirst', sourceLicense: 'CC0 1.0', sourceUrl: 'https://apps.zum.de/apps/31417' }),
    ])

    expect(set.exercises[0].credit).toEqual({
      author: 'Karl Kirst',
      license: 'CC0 1.0',
      url: 'https://apps.zum.de/apps/31417',
      urlShowsAnswer: false,
    })
  })
})
