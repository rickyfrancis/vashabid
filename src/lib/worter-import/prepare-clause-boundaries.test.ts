// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { createWorterDatabase, type WorterConjugationRow, type WorterExampleRow, type WorterWordRow } from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const words: WorterWordRow[] = [
  { batch: 1, cefr: 'A1', display: 'er', forms_seen: '["er"]', id: 9, lemma: 'er', pos: 'pronoun', rank: 9 },
  { batch: 1, cefr: 'A1', display: 'und', forms_seen: '["und"]', id: 2, lemma: 'und', pos: 'conjunction', rank: 2 },
  { batch: 1, cefr: 'A1', display: 'mit', forms_seen: '["mit"]', id: 20, lemma: 'mit', pos: 'preposition', rank: 20 },
  { batch: 1, cefr: 'A1', display: 'an', forms_seen: '["an"]', id: 30, lemma: 'an', pos: 'preposition', rank: 30 },
  { batch: 1, cefr: 'A1', display: 'gehen', forms_seen: '["geht"]', id: 34, lemma: 'gehen', pos: 'verb', present_3sg: 'geht', rank: 34 },
  {
    batch: 3,
    cefr: 'A1',
    display: 'anfangen',
    forms_seen: '["anfangen", "fängt"]',
    id: 295,
    lemma: 'anfangen',
    pos: 'verb',
    present_3sg: 'fängt an',
    rank: 295,
    separable: 1,
  },
  {
    article: 'der',
    batch: 4,
    cefr: 'A1',
    display: 'der Sport',
    forms_seen: '["sport"]',
    gender: 'm',
    id: 400,
    lemma: 'Sport',
    pos: 'noun',
    rank: 400,
  },
  {
    article: 'die',
    batch: 4,
    cefr: 'A1',
    display: 'die Musik',
    forms_seen: '["musik"]',
    gender: 'f',
    id: 410,
    lemma: 'Musik',
    pos: 'noun',
    rank: 410,
  },
  // *geht … an*: the split form a search past *und* would reach.
  {
    batch: 20,
    cefr: 'B1',
    display: 'angehen',
    forms_seen: '["angehen"]',
    id: 1990,
    lemma: 'angehen',
    pos: 'verb',
    present_3sg: 'geht an',
    rank: 1990,
    separable: 1,
  },
]

const conjugations: WorterConjugationRow[] = [
  { form: 'geht', person: 'er/sie/es', sort: 2, tense: 'Präsens', word_id: 34 },
  { form: 'fängt an', person: 'er/sie/es', sort: 2, tense: 'Präsens', word_id: 295 },
  { form: 'geht an', person: 'er/sie/es', sort: 2, tense: 'Präsens', word_id: 1990 },
]

const examples: WorterExampleRow[] = [
  { de: 'Er fängt mit Sport und Musik an.', id: 1, max_batch: 4, sort: 0, unknown: 0, word_id: 295 },
  { de: 'Er geht und fängt an.', id: 2, max_batch: 3, sort: 0, unknown: 0, word_id: 34 },
  { de: 'Er fängt um 10.30 Uhr an.', id: 3, max_batch: 1, sort: 1, unknown: 0, word_id: 295 },
  { de: 'Er fängt am 3. Mai an.', id: 4, max_batch: 1, sort: 2, unknown: 0, word_id: 295 },
]

describe('prepare: clause boundaries (rounds 2 and 3)', () => {
  const bundle = prepareBundle({ databasePath: createWorterDatabase(words, { conjugations, examples }), source })
  const tokensOf = (sentence: string) => {
    const example = bundle.collections.examples.find((candidate) => candidate.germanSentence === sentence)!
    return (example.tokens ?? []).map((token) => `${sentence.slice(token.start, token.end)}→${token.word ?? '?'}`)
  }

  test('between two phrases of one clause, und does not stop the particle search: fängt … an is anfangen', () => {
    expect(tokensOf('Er fängt mit Sport und Musik an.')).toEqual([
      'Er→er|pronoun',
      'fängt→anfangen|verb',
      'mit→mit|preposition',
      'Sport→Sport|noun',
      'und→und|conjunction',
      'Musik→Musik|noun',
      'an→anfangen|verb',
    ])
  })

  test("a number's punctuation (a time, an ordinal date) is no clause end: fängt … an is anfangen (round 3)", () => {
    expect(tokensOf('Er fängt um 10.30 Uhr an.')).toEqual(['Er→er|pronoun', 'fängt→anfangen|verb', 'um→?', 'Uhr→?', 'an→anfangen|verb'])
    expect(tokensOf('Er fängt am 3. Mai an.')).toEqual(['Er→er|pronoun', 'fängt→anfangen|verb', 'am→?', 'Mai→?', 'an→anfangen|verb'])
  })

  test('before a new clause it does: geht stays gehen, not angehen', () => {
    expect(tokensOf('Er geht und fängt an.')).toEqual([
      'Er→er|pronoun',
      'geht→gehen|verb',
      'und→und|conjunction',
      'fängt→anfangen|verb',
      'an→anfangen|verb',
    ])
  })
})
