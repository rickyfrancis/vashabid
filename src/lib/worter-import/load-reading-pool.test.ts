// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import { loadBundle } from './load'
import type { PreparedReadingSentence } from './reading-pool'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

const word = (lemma: string, wordType: PreparedWord['wordType'], rank: number): PreparedWord => ({
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: [],
  gender: null,
  headword: lemma,
  importKey: `${lemma}|${wordType}`,
  lemma,
  measures: noWordMeasures,
  rank,
  slug: lemma.toLowerCase(),
  usageLabels: [],
  wordType,
})
const ich = word('ich', 'pronoun', 3)
const mir = word('mir', 'pronoun', 40)

const giftSentence: PreparedReadingSentence = {
  allWordsMaxBatch: 10,
  batch: 10,
  englishTranslation: 'I gave myself a book.',
  germanSentence: 'Ich schenkte mir ein Buch.',
  importKey: '901',
  kind: 'learner-sentence',
  newWords: 1,
  order: 0,
  recordingUrl: 'https://tatoeba.org/audio/download/4751887',
  tokens: [
    { end: 3, start: 0, word: 'ich|pronoun' },
    { end: 12, start: 4, word: 'schenken|verb' },
    { end: 16, start: 13, word: 'mir|pronoun' },
  ],
  unknownWords: 0,
}
const filmLine: PreparedReadingSentence = {
  allWordsMaxBatch: 10,
  batch: 10,
  englishTranslation: null,
  germanSentence: 'Ich mir.',
  importKey: '902',
  kind: 'film-tv-line',
  newWords: 2,
  order: 1,
  recordingUrl: null,
  tokens: [],
  unknownWords: 0,
}

function bundleOf(sentences: PreparedReadingSentence[]): PreparedBundle {
  return preparedBundle({ 'reading-pool': sentences, words: [ich, mir] })
}

const now = () => new Date('2026-12-10T10:00:00.000Z')

function versionedFake() {
  return createFakePayload({}, { versioned: ['words', 'reading-pool'] })
}

type Fake = ReturnType<typeof createFakePayload>

function stored(fake: Fake, importKey: string) {
  const sentence = fake.docs('reading-pool').find((doc) => doc.importKey === importKey)
  if (!sentence) throw new Error(`No stored reading sentence ${importKey}`)
  return sentence
}

function readingCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'reading-pool')
}

describe('load: the reading pool', () => {
  test('the first import creates each reading sentence, published, its words linked by stored id', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([giftSentence, filmLine]), { now })

    const idOf = (importKey: string) => fake.docs('words').find((doc) => doc.importKey === importKey)?.id
    expect(stored(fake, '901')).toMatchObject({
      _status: 'published',
      batch: 10,
      edited: false,
      english: { translation: 'I gave myself a book.' },
      germanSentence: 'Ich schenkte mir ein Buch.',
      importFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      importFingerprintFields: [
        'allWordsMaxBatch',
        'batch',
        'englishTranslation',
        'germanSentence',
        'kind',
        'newWords',
        'order',
        'recordingUrl',
        'tokenLinks',
        'unknownWords',
      ],
      kind: 'learner-sentence',
      lifecycleStatus: 'active',
      order: 0,
      recordingUrl: 'https://tatoeba.org/audio/download/4751887',
      scores: { allWordsMaxBatch: 10, newWords: 1, unknownWords: 0 },
      // schenken is not in the bundle: its token links to none.
      tokenLinks: [
        { end: 3, start: 0, word: idOf('ich|pronoun') },
        { end: 12, start: 4, word: null },
        { end: 16, start: 13, word: idOf('mir|pronoun') },
      ],
    })
    expect(stored(fake, '902')).toMatchObject({ english: { translation: null }, kind: 'film-tv-line' })
    expect(readingCounts(importRun)).toMatchObject({ created: 2, inBundle: 2, loaded: 2, untouched: 0 })
    expect(fake.versions('reading-pool')).toHaveLength(2)
  })

  test('a repeat import of the same bundle leaves every reading sentence untouched', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([giftSentence, filmLine])
    await loadBundle(fake.payload, bundle, { now })
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(readingCounts(importRun)).toMatchObject({ created: 0, untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.versions('reading-pool')).toHaveLength(2)
  })

  test('a Wörter change to an unedited reading sentence updates it, with a version row', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([giftSentence]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...giftSentence, newWords: 2, order: 4 }]), { now })

    expect(readingCounts(importRun)).toMatchObject({ updated: 1 })
    expect(stored(fake, '901')).toMatchObject({ edited: false, order: 4, scores: { newWords: 2 } })
    expect(fake.versions('reading-pool')).toHaveLength(2)
  })

  test("an editor's change makes a reading sentence edited: a later Wörter change is an import conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([giftSentence]), { now })
    await fake.payload.update({
      collection: 'reading-pool',
      data: { english: { translation: 'I gave a book to myself.' } },
      id: stored(fake, '901').id,
    } as never)

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...giftSentence, englishTranslation: 'I gave me a book.' }]),
      { now },
    )

    expect(readingCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, '901')).toMatchObject({
      english: { translation: 'I gave a book to myself.' },
      openImportConflict: true,
    })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({
        collection: 'reading-pool',
        importKey: '901',
        incomingValues: expect.objectContaining({ english: { translation: 'I gave me a book.' } }),
        status: 'open',
        title: 'Ich schenkte mir ein Buch.',
      }),
    ])
  })

  test('a reading sentence Wörter no longer has is archived, not deleted', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([giftSentence, filmLine]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([giftSentence]), { now })

    expect(readingCounts(importRun)).toMatchObject({ archived: 1, untouched: 1 })
    expect(stored(fake, '902')).toMatchObject({ archivedByImport: true, lifecycleStatus: 'archived' })
    expect(fake.docs('reading-pool')).toHaveLength(2)
  })
})
