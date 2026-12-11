// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle, type PrepareOptions } from './prepare'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'
import { insertMistakeRows, type WorterFalseFriendRow } from './test-support/worter-mistakes'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const words: WorterWordRow[] = [
  { batch: 1, cefr: 'A1', display: 'also', id: 31, lemma: 'also', pos: 'adverb', rank: 31 },
  { batch: 5, cefr: 'A2', display: 'also', id: 480, lemma: 'also', pos: 'conjunction', rank: 480 },
  { batch: 43, cefr: 'B1', display: 'lokal', id: 4215, lemma: 'lokal', pos: 'adjective', rank: 4215 },
  { article: 'das', batch: 46, cefr: 'B1', display: 'das Lokal', gender: 'n', id: 4542, lemma: 'Lokal', pos: 'noun', rank: 4542 },
]

/** False friends as Wörter stores them (from the snapshot). */
const falseFriends: WorterFalseFriendRow[] = [
  {
    de: 'also',
    en_means_de: 'auch',
    example: 'Also haben wir uns für die Alternative entschieden.',
    means_en: 'thus; therefore; so',
    not_en: 'also',
  },
  { de: 'Lokal', en_means_de: 'örtlich', example: null, means_en: 'pub; restaurant', not_en: 'local' },
  { de: 'Advokat', en_means_de: 'Befürworter', example: '', means_en: 'attorney; lawyer', not_en: 'advocate' },
]

function prepare(rows: readonly WorterFalseFriendRow[] = falseFriends, options: Partial<PrepareOptions> = {}) {
  const databasePath = createWorterDatabase(words)
  insertMistakeRows(databasePath, { falseFriends: rows })
  return prepareBundle({ databasePath, source, ...options })
}

describe('prepare: false friends', () => {
  test('every false friend keyed by its German, with what it means and does not mean', () => {
    const bundle = prepare()
    const prepared = bundle.collections['false-friends']

    expect(prepared.map((friend) => friend.importKey)).toEqual(['also', 'Lokal', 'Advokat'])
    expect(prepared[0]).toEqual({
      englishWordGerman: 'auch',
      example: 'Also haben wir uns für die Alternative entschieden.',
      german: 'also',
      importKey: 'also',
      means: 'thus; therefore; so',
      notMeans: 'also',
      word: 'also|adverb',
    })
    expect(prepared[2]).toMatchObject({ example: null, word: null })
    expect(bundle.manifest.counts['false-friends']).toBe(3)
  })

  test("the word is the most frequent list word with exactly that lemma (das Lokal, not lokal)", () => {
    expect(prepare().collections['false-friends'][1]).toMatchObject({ word: 'Lokal|noun' })
  })

  test('a subset (the seed fixture) keeps every false friend', () => {
    expect(prepare(falseFriends, { batches: [1] }).collections['false-friends']).toHaveLength(3)
  })

  test('a German word given twice stops prepare', () => {
    expect(() => prepare([...falseFriends, { de: ' also ', means_en: 'so' }])).toThrow(
      /False friend "also" is in Wörter twice/,
    )
  })
})
