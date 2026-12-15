// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle, type PrepareOptions } from './prepare'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'
import { insertReadingRows, type WorterReadingRow } from './test-support/worter-reading'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const words: WorterWordRow[] = [
  { batch: 1, cefr: 'A1', display: 'ich', forms_seen: '["ich"]', id: 3, lemma: 'ich', pos: 'pronoun', rank: 3 },
  { batch: 1, cefr: 'A1', display: 'mir', forms_seen: '["mir"]', id: 40, lemma: 'mir', pos: 'pronoun', rank: 40 },
  { batch: 1, cefr: 'A1', display: 'ein', forms_seen: '["ein"]', id: 20, lemma: 'ein', pos: 'article/determiner', rank: 20 },
  {
    article: 'das',
    batch: 2,
    cefr: 'A1',
    display: 'das Buch',
    forms_seen: '["buch", "bücher"]',
    gender: 'n',
    id: 150,
    lemma: 'Buch',
    pos: 'noun',
    rank: 150,
  },
  { batch: 10, cefr: 'A2', display: 'schenken', forms_seen: '["schenkte"]', id: 950, lemma: 'schenken', pos: 'verb', rank: 950 },
]

/** Reading sentences as Wörter stores them, out of order. */
const readingPool: WorterReadingRow[] = [
  {
    audio_attribution_url: 'https://tatoeba.org/user/profile/someone',
    audio_by: 'someone',
    audio_license: 'CC BY 4.0',
    audio_url: 'https://tatoeba.org/audio/download/4751887',
    batch: 10,
    de: ' Er schenkte mir ein Buch. ',
    en: 'He gave me a book.',
    id: 902,
    max_batch: 10,
    new_words: 1,
    sort: 1,
    source_id: 4751887,
    unknown: 1,
  },
  {
    batch: 10,
    de: 'Ich schenkte mir ein Buch.',
    en: 'I gave myself a book.',
    id: 901,
    max_batch: 10,
    new_words: 1,
    sort: 0,
    source_id: 1325281,
    unknown: 0,
  },
  { batch: 1, de: 'Ich mir.', en: null, id: 7, max_batch: 1, new_words: 2, sort: 0, source: 'opensubtitles', unknown: 0 },
]

function prepare(rows: readonly WorterReadingRow[] = readingPool, options: Partial<PrepareOptions> = {}) {
  const databasePath = createWorterDatabase(words)
  insertReadingRows(databasePath, { readingPool: rows })
  return prepareBundle({ databasePath, source, ...options })
}

describe('prepare: the reading pool', () => {
  test("every batch's reading sentences in Wörter's order, with the fields the import keeps", () => {
    const bundle = prepare()
    const sentences = bundle.collections['reading-pool']

    expect(sentences.map((sentence) => sentence.importKey)).toEqual(['7', '901', '902'])
    expect(sentences[2]).toEqual({
      allWordsMaxBatch: 10,
      batch: 10,
      englishTranslation: 'He gave me a book.',
      germanSentence: 'Er schenkte mir ein Buch.',
      importKey: '902',
      kind: 'learner-sentence',
      newWords: 1,
      order: 1,
      recordingAttributionUrl: 'https://tatoeba.org/user/profile/someone',
      recordingLicense: 'CC BY 4.0',
      recordingSpeaker: 'someone',
      recordingUrl: 'https://tatoeba.org/audio/download/4751887',
      tokens: [
        { end: 2, start: 0, word: null },
        { end: 11, start: 3, word: 'schenken|verb' },
        { end: 15, start: 12, word: 'mir|pronoun' },
        { end: 19, start: 16, word: 'ein|article-determiner' },
        { end: 24, start: 20, word: 'Buch|noun' },
      ],
      unknownWords: 1,
    })
    expect(bundle.manifest.counts['reading-pool']).toBe(3)
  })

  test("without an attribution link in Wörter, a recording's link is the speaker's Tatoeba profile (#54)", () => {
    const rows = readingPool.map((row) => ({ ...row, audio_attribution_url: null, audio_by: row.audio_by && 'Yeti' }))

    expect(prepare(rows).collections['reading-pool'][2]).toMatchObject({
      recordingAttributionUrl: 'https://tatoeba.org/en/user/profile/Yeti',
      recordingSpeaker: 'Yeti',
    })
  })

  test('the source names the kind and is not kept; a sentence without a recording has no credit', () => {
    const [filmLine] = prepare().collections['reading-pool']

    expect(filmLine).toMatchObject({
      englishTranslation: null,
      kind: 'film-tv-line',
      recordingAttributionUrl: null,
      recordingLicense: null,
      recordingSpeaker: null,
      recordingUrl: null,
    })
    const keys = Object.keys(filmLine)
    for (const leftOut of ['source', 'sourceId', 'sourceUrl']) {
      expect(keys).not.toContain(leftOut)
    }
  })

  test('an unknown source stops prepare', () => {
    expect(() => prepare([{ batch: 1, de: 'Ich.', id: 1, sort: 0, source: 'reddit' }])).toThrow(
      /Unknown Wörter example source "reddit" for the reading sentence 1/,
    )
  })

  test('a subset keeps the reading sentences of its batches, or of the reading batches it names', () => {
    expect(prepare(readingPool, { batches: [1] }).collections['reading-pool'].map((s) => s.importKey)).toEqual(['7'])
    const bundle = prepare(readingPool, { batches: [1], readingBatches: [1, 10] })
    expect(bundle.collections['reading-pool'].map((s) => s.importKey)).toEqual(['7', '901', '902'])
    expect(bundle.manifest.subset).toBe(true)
  })
})
