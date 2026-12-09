// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { createWorterDatabase } from './test-support/worter-database'
import { insertGrammar, type WorterGrammarTopicRow } from './test-support/worter-grammar'
import {
  insertGrammarExercises,
  type WorterGrammarExerciseRow,
} from './test-support/worter-grammar-exercises'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const topic = (id: string, sort: number, cefr = 'A1', requires = '[]'): WorterGrammarTopicRow => ({
  cefr,
  id,
  requires,
  sort,
  summary: `About ${id}.`,
  title: id,
})

const accusative = topic('accusative', 14)
const modalVerbs = topic('modal-verbs', 20)
const genitive = topic('genitive', 40, 'B1')

/** A fill-in with a word bank and an answer with an alternative. */
const fillIn: WorterGrammarExerciseRow = {
  answers: JSON.stringify(['den', 'einen|keinen']),
  hint: '  Masculine nouns change in the accusative.  ',
  id: 119,
  instructions: ' Fill in the article. ',
  options: JSON.stringify(['den', 'einen', 'keinen']),
  prompt: 'Ich sehe ___ Wolf und ___ Hund.',
  set_id: 'cas_03_01_fib',
  sort: 0,
  topic_id: 'accusative',
  type: 'fill_in',
}

function exerciseDatabase(
  exercises: readonly WorterGrammarExerciseRow[],
  topics: readonly WorterGrammarTopicRow[] = [accusative, modalVerbs, genitive],
): string {
  const databasePath = createWorterDatabase([])
  insertGrammar(databasePath, topics)
  insertGrammarExercises(databasePath, exercises)
  return databasePath
}

function prepareExercises(databasePath: string, options: Partial<Parameters<typeof prepareBundle>[0]> = {}) {
  return prepareBundle({ databasePath, source, ...options }).collections['grammar-exercises']
}

describe('prepare: grammar exercises', () => {
  test('turns each Wörter exercise into a grammar exercise keyed by set id and position', () => {
    const exercises = prepareExercises(exerciseDatabase([fillIn]))

    expect(exercises).toEqual([
      {
        answers: [
          { alternatives: [], answer: 'den' },
          { alternatives: ['keinen'], answer: 'einen' },
        ],
        cefrLevel: null,
        exerciseType: 'fill-in',
        grading: 'exact',
        hint: 'Masculine nouns change in the accusative.',
        importKey: 'cas_03_01_fib:0',
        instructions: 'Fill in the article.',
        options: ['den', 'einen', 'keinen'],
        order: 1,
        prompt: 'Ich sehe ___ Wolf und ___ Hund.',
        set: 'cas_03_01_fib',
        topic: 'accusative',
      },
    ])
  })

  test("orders each topic's exercises set by set in Wörter's order, then by position", () => {
    const row = (id: number, set_id: string, sort: number, topic_id = 'accusative') => ({
      ...fillIn,
      answers: '["den"]',
      id,
      options: null,
      prompt: 'Ich sehe ___ Wolf.',
      set_id,
      sort,
      topic_id,
    })
    const exercises = prepareExercises(
      exerciseDatabase([
        row(154, 'cas_03_04_mcr', 1),
        row(100, 'zum_31417', 0),
        row(129, 'cas_03_02_fib', 0),
        row(130, 'cas_03_02_fib', 2),
        row(155, 'cas_03_04_mcr', 0),
        row(1263, 'zum_42632', 0, 'modal-verbs'),
      ]),
    )

    expect(exercises.map(({ importKey, order, topic }) => [topic, importKey, order])).toEqual([
      ['accusative', 'zum_31417:0', 1],
      ['accusative', 'cas_03_02_fib:0', 2],
      ['accusative', 'cas_03_02_fib:2', 3],
      ['accusative', 'cas_03_04_mcr:0', 4],
      ['accusative', 'cas_03_04_mcr:1', 5],
      ['modal-verbs', 'zum_42632:0', 1],
    ])
  })

  test('reads every exercise type and both gradings', () => {
    const exercises = prepareExercises(
      exerciseDatabase([
        {
          answers: JSON.stringify(['sollten', 'dürften']),
          cefr: 'B1',
          id: 10,
          options: JSON.stringify(['dürften', 'sollten', 'müssen']),
          prompt: '__________ wir uns jetzt umarmen?',
          set_id: 'mod_05_01_mcr',
          sort: 0,
          topic_id: 'modal-verbs',
          type: 'multiple_choice',
        },
        {
          answers: JSON.stringify(['darfst', 'dürft|darf']),
          id: 11,
          options: JSON.stringify(['darf', 'darfst', 'dürft']),
          prompt: 'du ___ ihr ___',
          set_id: 'zum_42632',
          sort: 0,
          topic_id: 'modal-verbs',
          type: 'drag_text',
        },
        {
          answers: JSON.stringify(['kann', 'kommen']),
          id: 12,
          prompt: 'Ich kann heute nicht kommen.',
          set_id: 'zum_41735',
          sort: 0,
          topic_id: 'modal-verbs',
          type: 'mark_words',
        },
        {
          answers: JSON.stringify(['Ich werde morgen kommen.']),
          grading: 'model_answer',
          id: 13,
          prompt: 'ich / morgen / kommen (future) ___',
          set_id: 'con_06_01_fib',
          sort: 9,
          topic_id: 'modal-verbs',
          type: 'fill_in',
        },
      ]),
    )

    expect(
      exercises.map(({ answers, cefrLevel, exerciseType, grading, options }) => ({
        answers,
        cefrLevel,
        exerciseType,
        grading,
        options,
      })),
    ).toEqual([
      {
        answers: [{ alternatives: ['dürften'], answer: 'sollten' }],
        cefrLevel: 'B1',
        exerciseType: 'multiple-choice',
        grading: 'exact',
        options: ['dürften', 'sollten', 'müssen'],
      },
      {
        answers: [
          { alternatives: [], answer: 'darfst' },
          { alternatives: ['darf'], answer: 'dürft' },
        ],
        cefrLevel: null,
        exerciseType: 'drag-text',
        grading: 'exact',
        options: ['darf', 'darfst', 'dürft'],
      },
      {
        answers: [
          { alternatives: [], answer: 'kann' },
          { alternatives: [], answer: 'kommen' },
        ],
        cefrLevel: null,
        exerciseType: 'mark-words',
        grading: 'exact',
        options: [],
      },
      {
        answers: [{ alternatives: [], answer: 'Ich werde morgen kommen.' }],
        cefrLevel: null,
        exerciseType: 'fill-in',
        grading: 'model-answer',
        options: [],
      },
    ])
  })

  test('never copies the source, license, author, link or source id', () => {
    const [exercise] = prepareExercises(exerciseDatabase([fillIn]))

    expect(JSON.stringify(exercise)).not.toMatch(/grimm|CC BY|coerll|Grimm Grammar team|4711/)
  })

  test.each([
    ['type', { type: 'crossword' }, /Unknown Wörter exercise type "crossword" for grammar exercise cas_03_01_fib:0/],
    ['grading', { grading: 'fuzzy' }, /Unknown Wörter exercise grading "fuzzy" for grammar exercise cas_03_01_fib:0/],
  ])('an unknown %s stops prepare', (_, change, message) => {
    expect(() => prepareExercises(exerciseDatabase([{ ...fillIn, ...change }]))).toThrow(message)
  })

  test.each([
    ['blanks and answers that do not pair up', { prompt: 'Ich sehe ___ Wolf.' }, /1 blanks .* 2 answers/],
    [
      'a right option missing from the options',
      { answers: '["den"]', options: '["dem", "der"]', prompt: 'Ich sehe ___ Wolf.', type: 'multiple_choice' },
      /not among the options: den/,
    ],
    [
      'a word to mark missing from the prompt',
      { answers: '["sehe", "Hund"]', options: null, prompt: 'Ich sehe den Wolf.', type: 'mark_words' },
      /in the prompt’s order/,
    ],
    [
      'a model answer on anything but a fill-in (the player grades the other types exactly)',
      { answers: '["den"]', grading: 'model_answer', options: '["den", "dem"]', prompt: 'Ich sehe ___ Wolf.', type: 'multiple_choice' },
      /Only a fill-in can have a model answer \(this is a multiple choice\)/,
    ],
  ])('an exercise that cannot be played stops prepare: %s', (_, change, message) => {
    expect(() => prepareExercises(exerciseDatabase([{ ...fillIn, ...change }]))).toThrow(message)
  })

  test("an exercise for a topic Wörter doesn't have stops prepare", () => {
    expect(() => prepareExercises(exerciseDatabase([{ ...fillIn, topic_id: 'cases' }]))).toThrow(
      'Grammar exercise cas_03_01_fib:0 practises cases, which Wörter has no topic for',
    )
  })

  test("the seed fixture's subset keeps the exercises of its topics only", () => {
    const exercises = prepareExercises(
      exerciseDatabase([fillIn, { ...fillIn, id: 1593, set_id: 'gen_genitive', topic_id: 'genitive' }]),
      { grammarSubset: { cefrLevels: ['A1'], extraTopics: [] } },
    )

    expect(exercises.map((exercise) => exercise.importKey)).toEqual(['cas_03_01_fib:0'])
  })

  test('the manifest counts the exercises', () => {
    const bundle = prepareBundle({ databasePath: exerciseDatabase([fillIn]), source })

    expect(bundle.manifest.counts['grammar-exercises']).toBe(1)
  })

  test('leaves out empty options (a word bank ending in "")', () => {
    const [exercise] = prepareExercises(
      exerciseDatabase([{ ...fillIn, options: JSON.stringify(['den', ' ', 'einen', '']) }]),
    )

    expect(exercise.options).toEqual(['den', 'einen'])
  })
})
