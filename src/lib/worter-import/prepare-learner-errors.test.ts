// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle, type PrepareOptions } from './prepare'
import { createWorterDatabase } from './test-support/worter-database'
import { insertGrammar } from './test-support/worter-grammar'
import {
  insertMistakeRows,
  type WorterLearnerErrorExampleRow,
  type WorterLearnerErrorRow,
} from './test-support/worter-mistakes'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const topics = [
  { cefr: 'A1', id: 'articles', sort: 1, title: 'Articles' },
  { cefr: 'A1', id: 'noun-plural', sort: 2, title: 'Noun plural' },
  { cefr: 'A2', id: 'adjective-endings', sort: 3, title: 'Adjective endings' },
]

const morphol = 'Wrong ending: an existing form in the wrong case, gender or number (*mit meine Freunde)'

/** Learner errors as Wörter stores them (from the snapshot), out of order. */
const learnerErrors: WorterLearnerErrorRow[] = [
  { description: morphol, error_type: 'G_Morphol_Wrong', errors: 918, level: 'A2', per_100_words: 4.36, texts: 306, topic_id: 'adjective-endings', words: 21038 },
  { description: morphol, error_type: 'G_Morphol_Wrong', errors: 137, level: 'A1', per_100_words: 6.19, texts: 57, topic_id: 'adjective-endings', words: 2212 },
  { description: 'Articles: missing, extra or wrong article', error_type: 'G_Art', errors: 49, level: 'A1', per_100_words: 2.22, texts: 57, topic_id: 'articles', words: 2212 },
  { description: 'Articles: missing, extra or wrong article', error_type: 'G_Art', errors: 0, level: 'C2', per_100_words: 0, texts: 4, topic_id: 'articles', words: 1106 },
]

const examples: WorterLearnerErrorExampleRow[] = [
  { corrected: 'Es gibt viele Grünanlagen.', error_type: 'G_Morphol_Wrong', learner: 'Es gibt viele [Grünanlage].', level: 'A2', text_id: '1031_0003387', topic_id: 'noun-plural' },
  { corrected: 'Ich habe einen Bruder.', error_type: 'G_Morphol_Wrong', learner: 'Ich habe [ein] Bruder.', level: 'A1', text_id: null, topic_id: null },
  { corrected: 'Die Konditionen waren nicht günstig.', error_type: 'G_Morphol_Wrong', learner: 'Die Konditionen war nicht [günstige].', level: 'A2', text_id: '1023_0109030', topic_id: 'adjective-endings' },
]

function prepare(
  options: Partial<PrepareOptions> = {},
  rows: { examples?: WorterLearnerErrorExampleRow[]; learnerErrors?: WorterLearnerErrorRow[] } = {},
) {
  const databasePath = createWorterDatabase([])
  insertGrammar(databasePath, topics)
  insertMistakeRows(databasePath, {
    learnerErrorExamples: rows.examples ?? examples,
    learnerErrors: rows.learnerErrors ?? learnerErrors,
  })
  return prepareBundle({ databasePath, source, ...options })
}

describe('prepare: learner errors', () => {
  test('one learner error per error type, with its figures per CEFR level and its learner sentences', () => {
    const bundle = prepare()
    const errors = bundle.collections['learner-errors']

    expect(errors.map((error) => error.importKey)).toEqual(['G_Art', 'G_Morphol_Wrong'])
    expect(errors[1]).toEqual({
      description: morphol,
      errorType: 'G_Morphol_Wrong',
      examples: [
        { correctedSentence: 'Ich habe einen Bruder.', learnerSentence: 'Ich habe [ein] Bruder.', level: 'A1', textId: null, topic: null },
        {
          correctedSentence: 'Es gibt viele Grünanlagen.',
          learnerSentence: 'Es gibt viele [Grünanlage].',
          level: 'A2',
          textId: '1031_0003387',
          topic: 'noun-plural',
        },
        {
          correctedSentence: 'Die Konditionen waren nicht günstig.',
          learnerSentence: 'Die Konditionen war nicht [günstige].',
          level: 'A2',
          textId: '1023_0109030',
          topic: 'adjective-endings',
        },
      ],
      importKey: 'G_Morphol_Wrong',
      levels: [
        { errors: 137, level: 'A1', per100Words: 6.19, texts: 57, words: 2212 },
        { errors: 918, level: 'A2', per100Words: 4.36, texts: 306, words: 21038 },
      ],
      topic: 'adjective-endings',
    })
    expect(errors[0]).toMatchObject({ examples: [], levels: [{ level: 'A1' }, { level: 'C2' }], topic: 'articles' })
    expect(bundle.manifest.counts['learner-errors']).toBe(2)
  })

  test('a subset (the seed fixture) keeps every learner error', () => {
    expect(prepare({ batches: [1] }).collections['learner-errors']).toHaveLength(2)
  })

  test('an unknown CEFR level stops prepare', () => {
    expect(() => prepare({}, { examples: [{ ...examples[0], level: 'A0' }] })).toThrow(
      /Unknown CEFR level "A0" for learner error G_Morphol_Wrong/,
    )
    expect(() => prepare({}, { learnerErrors: [{ ...learnerErrors[0], level: 'D1' }] })).toThrow(
      /Unknown CEFR level "D1" for learner error G_Morphol_Wrong/,
    )
  })

  test('a topic Wörter does not have, or an example of an unknown error type, stops prepare', () => {
    expect(() => prepare({}, { examples: [{ ...examples[0], topic_id: 'dual' }] })).toThrow(
      /Learner error G_Morphol_Wrong belongs to dual, which Wörter has no topic for/,
    )
    expect(() => prepare({}, { examples: [{ ...examples[0], error_type: 'G_Typo' }] })).toThrow(
      /A learner error example has the error type G_Typo, which Wörter has no figures for/,
    )
  })

  test('a level given twice for one error type stops prepare', () => {
    expect(() => prepare({}, { learnerErrors: [...learnerErrors, learnerErrors[1]] })).toThrow(
      /Learner error G_Morphol_Wrong has level A1 twice/,
    )
  })
})
