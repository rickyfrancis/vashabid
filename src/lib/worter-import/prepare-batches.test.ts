// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { addBatchFigures } from './test-support/worter-batches'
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
const euch: WorterWordRow = {
  batch: 2,
  cefr: 'A1',
  display: 'euch',
  english: '["you"]',
  lemma: 'euch',
  pos: 'pronoun',
  rank: 101,
}

// Batches 1 and 2 as the Wörter snapshot has them.
const batchRows = [
  {
    batch: 1,
    coverage_spoken: 61.7291,
    coverage_written: 43.254,
    gain_spoken: 61.7291,
    gain_written: 43.254,
    words: 100,
  },
  {
    batch: 2,
    coverage_spoken: 69.9714,
    coverage_written: 48.9795,
    gain_spoken: 8.2423,
    gain_written: 5.7255,
    words: 100,
  },
]

describe('prepare: batches', () => {
  test("turns each Wörter batch into a batch document keyed by its number, with Wörter's coverage figures", () => {
    const databasePath = createWorterDatabase([der, sein, euch])
    addBatchFigures(databasePath, { batches: batchRows })

    const bundle = prepareBundle({ databasePath, source })

    expect(bundle.collections.batches).toEqual([
      {
        batch: 1,
        coverageSpoken: 61.7291,
        coverageWritten: 43.254,
        gainSpoken: 61.7291,
        gainWritten: 43.254,
        importKey: '1',
        words: 100,
      },
      {
        batch: 2,
        coverageSpoken: 69.9714,
        coverageWritten: 48.9795,
        gainSpoken: 8.2423,
        gainWritten: 5.7255,
        importKey: '2',
        words: 100,
      },
    ])
    expect(bundle.manifest.counts.batches).toBe(2)
  })

  test('keeps only the chosen batches for the seed fixture', () => {
    const databasePath = createWorterDatabase([der, sein, euch])
    addBatchFigures(databasePath, { batches: batchRows })

    const bundle = prepareBundle({ batches: [1], databasePath, source })

    expect(bundle.collections.batches.map((batch) => batch.importKey)).toEqual(['1'])
    expect(bundle.manifest.counts.batches).toBe(1)
  })
})

describe('prepare: CEFR milestones', () => {
  // Wörter's cefr_batches as the snapshot has them (two of its five rows).
  const cefrBatches = [
    { batch: 20, cefr: 'A2', learnt_words: 1234, rated_words: 2405, share: 0.5131 },
    { batch: 15, cefr: 'A1', learnt_words: 754, rated_words: 1467, share: 0.514 },
  ]

  test('one document with the batch at which each CEFR level is reached, in level order', () => {
    const databasePath = createWorterDatabase([der])
    addBatchFigures(databasePath, { cefrBatches })

    const bundle = prepareBundle({ databasePath, source })

    expect(bundle.globals['cefr-milestones']).toEqual({
      importKey: 'cefr-milestones',
      milestones: [
        { batch: 15, cefrLevel: 'A1', learntWords: 754, ratedWords: 1467, share: 0.514 },
        { batch: 20, cefrLevel: 'A2', learntWords: 1234, ratedWords: 2405, share: 0.5131 },
      ],
    })
    expect(bundle.manifest.counts['cefr-milestones']).toBe(1)
  })

  test('keeps every milestone in the seed fixture, whichever batches it holds', () => {
    const databasePath = createWorterDatabase([der])
    addBatchFigures(databasePath, { cefrBatches })

    const bundle = prepareBundle({ batches: [1], databasePath, source })

    expect(bundle.globals['cefr-milestones'].milestones).toHaveLength(2)
  })

  test('stops on a CEFR level Vashabid does not know', () => {
    const databasePath = createWorterDatabase([der])
    addBatchFigures(databasePath, {
      cefrBatches: [{ batch: 40, cefr: 'C3', learnt_words: 1, rated_words: 2, share: 0.5 }],
    })

    expect(() => prepareBundle({ databasePath, source })).toThrow(/CEFR level "C3"/)
  })
})
