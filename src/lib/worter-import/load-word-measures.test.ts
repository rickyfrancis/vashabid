// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import { loadBundle } from './load'

const sein: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['be'],
  gender: null,
  headword: 'sein',
  importKey: 'sein|verb',
  lemma: 'sein',
  measures: {
    coverageShareSpoken: 4.15792,
    coverageShareWritten: 1.99528,
    coverageSpoken: 10.0441,
    coverageWritten: 12.4602,
    frequency: 6_307_789,
    perMillion: 41_579.2,
    registerFlag: 'neutral',
    spokenPerMillion: 41_579.2,
    writtenPerMillion: 20_300.588,
    writtenRank: 4,
  },
  rank: 2,
  slug: 'sein',
  usageLabels: [],
  wordType: 'verb',
}

function bundleOf(words: PreparedWord[]): PreparedBundle {
  const bundle = {
    collections: { batches: [], words },
    manifest: {
      counts: { batches: 0, words: words.length },
      sourceSha256: 'c'.repeat(64),
      worterVersion: 'db-test',
    },
  }
  return bundle as unknown as PreparedBundle
}

describe("load: a word's measured figures", () => {
  test('the import writes the figures and coverage shares on the word', async () => {
    const fake = createFakePayload()

    await loadBundle(fake.payload, bundleOf([sein]))

    expect(fake.docs('words')[0]).toMatchObject({ measures: sein.measures })
  })

  test('figures Wörter changed update an unedited word', async () => {
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf([sein]))

    const remeasured = { ...sein, measures: { ...sein.measures, coverageSpoken: 10.05 } }
    const { importRun } = await loadBundle(fake.payload, bundleOf([remeasured]))

    expect(fake.docs('words')[0]).toMatchObject({ measures: { coverageSpoken: 10.05 } })
    expect(importRun.counts?.find((count) => count.collection === 'words')).toMatchObject({
      updated: 1,
    })
  })
})
