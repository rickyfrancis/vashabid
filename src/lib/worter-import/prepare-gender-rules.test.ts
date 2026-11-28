// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterGenderRuleRow,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const ung: WorterGenderRuleRow = {
  article: 'die',
  examples: 'die Ordnung, die Ahnung',
  exceptions_example: 'der Hornung',
  families: 1838,
  family_exceptions: 8,
  gender: 'f',
  note: 'nouns from verbs: die Zeitung, die Wohnung',
  nouns: 5332,
  reliability: 0.996,
  suffix: '-ung',
  type_reliability: 0.998,
  wikipedia: 'rule: die',
  word_exceptions: 0,
  words: 570,
}

const ist: WorterGenderRuleRow = {
  article: 'der',
  examples: 'der Polizist, der Journalist',
  exceptions_example: null,
  families: 295,
  family_exceptions: 2,
  gender: 'm',
  note: null,
  nouns: 364,
  reliability: 0.993,
  suffix: '-ist',
  type_reliability: 0.995,
  wikipedia: 'not listed',
  word_exceptions: 0,
  words: 26,
}

const sein: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'sein',
  english: '["be"]',
  lemma: 'sein',
  pos: 'verb',
  rank: 2,
}

describe('prepare: gender rules', () => {
  test("turns each of Wörter's gender rules into a gender rule keyed by its ending", () => {
    const databasePath = createWorterDatabase([sein], { gender_rules: [ung, ist] })

    const bundle = prepareBundle({ databasePath, source })

    expect(bundle.collections['gender-rules']).toEqual([
      {
        article: 'die',
        ending: '-ung',
        examples: 'die Ordnung, die Ahnung',
        exceptionsExample: 'der Hornung',
        families: 1838,
        familyExceptions: 8,
        importKey: '-ung',
        listedOnWikipedia: true,
        listWordExceptions: 0,
        listWords: 570,
        note: 'nouns from verbs: die Zeitung, die Wohnung',
        nouns: 5332,
        reliability: 0.996,
        typeReliability: 0.998,
      },
      {
        article: 'der',
        ending: '-ist',
        examples: 'der Polizist, der Journalist',
        exceptionsExample: null,
        families: 295,
        familyExceptions: 2,
        importKey: '-ist',
        listedOnWikipedia: false,
        listWordExceptions: 0,
        listWords: 26,
        note: null,
        nouns: 364,
        reliability: 0.993,
        typeReliability: 0.995,
      },
    ])
    expect(bundle.manifest.counts).toMatchObject({ 'gender-rules': 2, words: 1 })
  })

  test('the seed fixture keeps every gender rule, whatever batches it takes', () => {
    const databasePath = createWorterDatabase([sein], { gender_rules: [ung, ist] })

    const bundle = prepareBundle({ batches: [7], databasePath, source })

    expect(bundle.collections['gender-rules'].map((rule) => rule.importKey)).toEqual([
      '-ung',
      '-ist',
    ])
  })

  test('stops on a gender rule whose article Vashabid does not know', () => {
    const databasePath = createWorterDatabase([sein], {
      gender_rules: [{ ...ung, article: 'dem' }],
    })

    expect(() => prepareBundle({ databasePath, source })).toThrow(/article "dem"/)
  })
})
