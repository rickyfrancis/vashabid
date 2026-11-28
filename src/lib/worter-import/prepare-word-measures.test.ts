// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { addBatchFigures, type WorterWordFigures } from './test-support/worter-batches'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const der: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'der / die / das',
  english: '["the"]',
  lemma: 'der',
  pos: 'article/determiner',
  rank: 1,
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
const ich: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'ich',
  english: '["I"]',
  lemma: 'ich',
  pos: 'pronoun',
  rank: 3,
}

/**
 * A tiny Wörter whose news corpus has exactly 1,000 tokens and whose spoken
 * figures are per million spoken tokens, as Wörter's are: the shares can be
 * worked out by hand. Coverage up to a word is Wörter's own (percent).
 */
const figures: WorterWordFigures[] = [
  {
    coverage_spoken: 5,
    coverage_written: 40,
    freq_spoken: 50_000,
    freq_written: 400_000,
    frequency: 7_500,
    per_million: 50_000,
    rank: 1,
    register_flag: 'neutral',
    written_count: 400,
    written_rank: 1,
  },
  {
    coverage_spoken: 7,
    coverage_written: 50,
    freq_spoken: 20_000,
    freq_written: 100_000,
    frequency: 3_000,
    per_million: 20_000,
    rank: 2,
    register_flag: 'written',
    written_count: 100,
    written_rank: 2,
  },
  {
    coverage_spoken: 8,
    coverage_written: 55,
    freq_spoken: 10_000,
    freq_written: 50_000,
    frequency: 1_500,
    per_million: 10_000,
    rank: 3,
    register_flag: null,
    written_count: 50,
    written_rank: null,
  },
]

function preparedWords() {
  const databasePath = createWorterDatabase([der, sein, ich])
  addBatchFigures(databasePath, { words: figures })
  return prepareBundle({ databasePath, source }).collections.words
}

describe("prepare: a word's measured figures", () => {
  test("carries Wörter's frequency, register flag, written rank and coverage up to the word", () => {
    const [, seinWord, ichWord] = preparedWords()

    expect(seinWord.measures).toMatchObject({
      coverageSpoken: 7,
      coverageWritten: 50,
      frequency: 3_000,
      perMillion: 20_000,
      registerFlag: 'written',
      spokenPerMillion: 20_000,
      writtenPerMillion: 100_000,
      writtenRank: 2,
    })
    expect(ichWord.measures).toMatchObject({ registerFlag: null, writtenRank: null })
  })

  test("derives the word's own coverage shares: its share of all spoken and of all written tokens, in percent", () => {
    const words = preparedWords()

    expect(
      words.map((word) => [
        word.lemma,
        word.measures.coverageShareSpoken,
        word.measures.coverageShareWritten,
      ]),
    ).toEqual([
      ['der', 5, 40],
      ['sein', 2, 10],
      ['ich', 1, 5],
    ])
  })

  test("summing the shares of ranks 1..N reproduces Wörter's coverage up to N", () => {
    const words = preparedWords()

    let spoken = 0
    let written = 0
    for (const word of words) {
      spoken += word.measures.coverageShareSpoken ?? 0
      written += word.measures.coverageShareWritten ?? 0
      expect(spoken).toBeCloseTo(word.measures.coverageSpoken ?? Number.NaN, 9)
      expect(written).toBeCloseTo(word.measures.coverageWritten ?? Number.NaN, 9)
    }
  })

  test('a word Wörter has no frequency for has no figures and no shares', () => {
    const databasePath = createWorterDatabase([der, sein])
    addBatchFigures(databasePath, { words: [figures[0]] })

    const [, seinWord] = prepareBundle({ databasePath, source }).collections.words

    expect(seinWord.measures).toEqual({
      coverageShareSpoken: null,
      coverageShareWritten: null,
      coverageSpoken: null,
      coverageWritten: null,
      frequency: null,
      perMillion: null,
      registerFlag: null,
      spokenPerMillion: null,
      writtenPerMillion: null,
      writtenRank: null,
    })
  })
})
