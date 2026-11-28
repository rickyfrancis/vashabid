// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterGenderRuleRow,
  type WorterNounCaseRow,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const frau: WorterWordRow = {
  article: 'die',
  articles_all: '["die"]',
  batch: 2,
  cefr: 'A1',
  display: 'die Frau',
  english: '["woman", "wife"]',
  gender: 'f',
  genitive: 'Frau',
  id: 112,
  lemma: 'Frau',
  plural: 'Frauen',
  pos: 'noun',
  rank: 112,
}

const frauCases: WorterNounCaseRow[] = [
  ['Nominativ', 'Singular', 'die Frau'],
  ['Nominativ', 'Plural', 'die Frauen'],
  ['Akkusativ', 'Singular', 'die Frau'],
  ['Akkusativ', 'Plural', 'die Frauen'],
  ['Dativ', 'Singular', 'der Frau'],
  ['Dativ', 'Plural', 'den Frauen'],
  ['Genitiv', 'Singular', 'der Frau'],
  ['Genitiv', 'Plural', 'der Frauen'],
].map(([grammaticalCase, number, form], sort) => ({
  case: grammaticalCase,
  form,
  number,
  sort,
  word_id: 112,
}))

const chen: WorterGenderRuleRow = {
  article: 'das',
  examples: 'das Mädchen, das Schätzchen',
  exceptions_example: 'der Groschen, der Latschen',
  families: 413,
  family_exceptions: 12,
  gender: 'n',
  note: 'diminutives: das Häuschen, das Mädchen',
  nouns: 657,
  reliability: 0.971,
  suffix: '-chen',
  type_reliability: 0.977,
  wikipedia: 'rule: das',
  word_exceptions: 2,
  words: 116,
}

const ment: WorterGenderRuleRow = {
  article: 'das',
  examples: 'das Medikament, das Experiment',
  exceptions_example: 'der Moment, der Zement',
  families: 109,
  family_exceptions: 5,
  gender: 'n',
  note: null,
  nouns: 201,
  reliability: 0.954,
  suffix: '-ment',
  type_reliability: 0.96,
  wikipedia: 'not listed',
  word_exceptions: 2,
  words: 27,
}

const maedchen: WorterWordRow = {
  article: 'das',
  articles_all: '["das"]',
  batch: 3,
  cefr: 'A1',
  display: 'das Mädchen',
  english: '["girl"]',
  gender: 'n',
  genitive: 'Mädchens',
  id: 218,
  lemma: 'Mädchen',
  plural: 'Mädchen',
  pos: 'noun',
  rank: 218,
}

const moment: WorterWordRow = {
  article: 'der',
  articles_all: '["der", "das"]',
  batch: 3,
  cefr: 'A2',
  display: 'der Moment',
  english: '["moment"]',
  gender: 'm',
  genitive: 'Moments',
  id: 244,
  lemma: 'Moment',
  plural: 'Momente',
  pos: 'noun',
  rank: 244,
}

const leute: WorterWordRow = {
  article: 'die',
  articles_all: null,
  batch: 2,
  cefr: 'A1',
  display: 'die Leute',
  english: '["people"]',
  gender: null,
  id: 150,
  lemma: 'Leute',
  plural_only: 1,
  pos: 'noun',
  rank: 150,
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

function wordOf(bundle: ReturnType<typeof prepareBundle>, importKey: string) {
  const word = bundle.collections.words.find((entry) => entry.importKey === importKey)
  if (!word) throw new Error(`${importKey} is not in the bundle`)
  return word
}

describe('prepare: noun forms', () => {
  test("a noun gets its article, every article of its spelling, plural, genitive and its 8 case forms with article", () => {
    const databasePath = createWorterDatabase([frau], {
      noun_cases: frauCases,
      noun_patterns: [{ plural_pattern: '-(e)n', word_id: 112 }],
    })

    const word = wordOf(prepareBundle({ databasePath, source }), 'Frau|noun')

    expect(word.gender).toBe('die')
    expect(word.noun).toEqual({
      allArticles: ['die'],
      article: 'die',
      cases: [
        { form: 'die Frau', grammaticalCase: 'nominative', number: 'singular' },
        { form: 'die Frauen', grammaticalCase: 'nominative', number: 'plural' },
        { form: 'die Frau', grammaticalCase: 'accusative', number: 'singular' },
        { form: 'die Frauen', grammaticalCase: 'accusative', number: 'plural' },
        { form: 'der Frau', grammaticalCase: 'dative', number: 'singular' },
        { form: 'den Frauen', grammaticalCase: 'dative', number: 'plural' },
        { form: 'der Frau', grammaticalCase: 'genitive', number: 'singular' },
        { form: 'der Frauen', grammaticalCase: 'genitive', number: 'plural' },
      ],
      genderException: false,
      genderRule: null,
      genitive: 'Frau',
      plural: 'Frauen',
      pluralIssue: null,
      pluralOnly: false,
      pluralPattern: '-(e)n',
      singularOnly: false,
    })
  })

  test('a noun names the gender rule its ending follows by the rule’s ending, or that it is an exception', () => {
    const databasePath = createWorterDatabase([maedchen, moment], {
      gender_rules: [chen, ment],
      noun_patterns: [
        { gender_exception: 0, gender_rule: '-chen', plural_pattern: '-', word_id: 218 },
        { gender_exception: 1, gender_rule: '-ment', plural_pattern: '-e', word_id: 244 },
      ],
    })

    const bundle = prepareBundle({ databasePath, source })

    expect(wordOf(bundle, 'Mädchen|noun').noun).toMatchObject({
      genderException: false,
      genderRule: '-chen',
      pluralPattern: '-',
    })
    expect(wordOf(bundle, 'Moment|noun').noun).toMatchObject({
      allArticles: ['der', 'das'],
      genderException: true,
      genderRule: '-ment',
    })
  })

  test('a plural-only noun keeps its article without a gender, and its plural issue', () => {
    const databasePath = createWorterDatabase([leute], {
      noun_patterns: [{ plural_issue: 'plural only', plural_pattern: null, word_id: 150 }],
    })

    const word = wordOf(prepareBundle({ databasePath, source }), 'Leute|noun')

    expect(word.gender).toBeNull()
    expect(word.noun).toMatchObject({
      allArticles: [],
      article: 'die',
      cases: [],
      pluralIssue: 'plural only',
      pluralOnly: true,
      singularOnly: false,
    })
  })

  test('a word that is not a noun has no noun forms', () => {
    const databasePath = createWorterDatabase([sein])

    expect(wordOf(prepareBundle({ databasePath, source }), 'sein|verb').noun).toBeUndefined()
  })

  test('stops on a case Vashabid does not know', () => {
    const databasePath = createWorterDatabase([frau], {
      noun_cases: [{ ...frauCases[0], case: 'Vokativ' }],
    })

    expect(() => prepareBundle({ databasePath, source })).toThrow(/case "Vokativ"/)
  })
})
