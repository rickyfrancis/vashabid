// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import type { PreparedExample } from './examples'
import { loadBundle } from './load'
import { prepareBundle } from './prepare'
import { preparedBundle } from './test-support/prepared-bundle'
import { createWorterDatabase, type WorterExampleRow, type WorterWordRow } from './test-support/worter-database'
import { noWordMeasures } from './word-measures'

const gehen: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['go', 'walk'],
  gender: null,
  headword: 'gehen',
  importKey: 'gehen|verb',
  lemma: 'gehen',
  measures: noWordMeasures,
  rank: 34,
  slug: 'gehen',
  usageLabels: [],
  wordType: 'verb',
}

const learnerSentence: PreparedExample = {
  allWordsMaxBatch: null,
  englishTranslation: "I'm not going.",
  germanSentence: 'Ich gehe nicht.',
  grammarTopic: null,
  grammarTopics: [],
  importKey: 'gehen|verb|learner-sentence|Ich gehe nicht.',
  kind: 'learner-sentence',
  meaningId: 'a1b2c3d4e5f60718',
  newsArticleUrl: null,
  newsDate: null,
  order: 0,
  otherWordsMaxBatch: 1,
  recordingUrl: 'https://tatoeba.org/audio/download/745993',
  unknownWords: 0,
  word: 'gehen|verb',
}
const newsSentence: PreparedExample = {
  allWordsMaxBatch: null,
  englishTranslation: null,
  germanSentence: 'Warum ist das so, und wie geht das?',
  grammarTopic: null,
  grammarTopics: [],
  importKey: 'gehen|verb|news-sentence|Warum ist das so, und wie geht das?',
  kind: 'news-sentence',
  meaningId: null,
  newsArticleUrl: 'https://www.derstandard.at/story/3000000225044',
  newsDate: '2024-06-20',
  order: 14,
  otherWordsMaxBatch: 1,
  recordingUrl: null,
  unknownWords: 0,
  word: 'gehen|verb',
}

function bundleOf(examples: PreparedExample[]): PreparedBundle {
  return preparedBundle({ examples, words: [gehen] })
}

const now = () => new Date('2026-11-28T10:00:00.000Z')

function versionedFake() {
  return createFakePayload({}, { versioned: ['words', 'examples'] })
}

type Fake = ReturnType<typeof createFakePayload>

function storedExample(fake: Fake, importKey: string) {
  const example = fake.docs('examples').find((doc) => doc.importKey === importKey)
  if (!example) throw new Error(`No stored example ${importKey}`)
  return example
}

function exampleCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'examples')
}

describe('load: examples', () => {
  test('the first import creates each example, published and linked to its word', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([learnerSentence, newsSentence]), { now })

    const word = fake.docs('words')[0]
    expect(storedExample(fake, learnerSentence.importKey)).toMatchObject({
      _status: 'published',
      edited: false,
      english: { translation: "I'm not going." },
      germanSentence: 'Ich gehe nicht.',
      importFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      // #61: the fingerprint records the imported fields it covers.
      importFingerprintFields: [
        'allWordsMaxBatch',
        'englishTranslation',
        'germanSentence',
        'grammarTopic',
        'grammarTopics',
        'kind',
        'meaningId',
        'newsArticleUrl',
        'newsDate',
        'order',
        'otherWordsMaxBatch',
        'recordingUrl',
        'unknownWords',
        'word',
      ],
      kind: 'learner-sentence',
      lifecycleStatus: 'active',
      meaningId: 'a1b2c3d4e5f60718',
      order: 0,
      recordingUrl: 'https://tatoeba.org/audio/download/745993',
      scores: { otherWordsMaxBatch: 1, unknownWords: 0 },
      word: word.id,
    })
    expect(storedExample(fake, newsSentence.importKey)).toMatchObject({
      english: { translation: null },
      kind: 'news-sentence',
      news: {
        articleUrl: 'https://www.derstandard.at/story/3000000225044',
        date: '2024-06-20T12:00:00.000Z',
      },
    })
    expect(exampleCounts(importRun)).toMatchObject({ created: 2, inBundle: 2, loaded: 2, untouched: 0 })
    expect(fake.versions('examples')).toHaveLength(2)
  })

  test('a repeat import of the same bundle leaves every example untouched', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([learnerSentence, newsSentence])
    await loadBundle(fake.payload, bundle, { now })
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(exampleCounts(importRun)).toMatchObject({ created: 0, untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.versions('examples')).toHaveLength(2)
  })

  test('an example as Postgres returns it (a date with a time, the word as a document) is untouched', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([newsSentence])
    await loadBundle(fake.payload, bundle, { now })
    const stored = storedExample(fake, newsSentence.importKey)
    // Read back from Postgres: the date as stored, the relationship populated, other key order.
    const readBack = {
      ...Object.fromEntries(Object.entries(stored).reverse()),
      news: { date: '2024-06-20T12:00:00.000Z', articleUrl: newsSentence.newsArticleUrl },
      id: stored.id,
      word: { id: stored.word, headword: 'gehen' },
    }
    const fresh = createFakePayload(
      { examples: [readBack], words: fake.docs('words') },
      { versioned: ['words', 'examples'] },
    )

    const { importRun } = await loadBundle(fresh.payload, bundle, { now })

    expect(exampleCounts(importRun)).toMatchObject({ untouched: 1, updated: 0 })
  })

  test('a Wörter change to an unedited example updates it, with a version row', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([learnerSentence]), { now })

    const changed = { ...learnerSentence, englishTranslation: "I'm not going.", order: 3, unknownWords: 1 }
    const { importRun } = await loadBundle(fake.payload, bundleOf([changed]), { now })

    expect(exampleCounts(importRun)).toMatchObject({ updated: 1 })
    expect(storedExample(fake, learnerSentence.importKey)).toMatchObject({
      edited: false,
      order: 3,
      scores: { unknownWords: 1 },
    })
    expect(fake.versions('examples')).toHaveLength(2)
  })

  test("an editor's change makes an example edited: a later Wörter change is an import conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([learnerSentence]), { now })
    const stored = storedExample(fake, learnerSentence.importKey)
    // An editor picks another meaning and publishes.
    await fake.payload.update({
      collection: 'examples',
      data: { meaningId: '0f1e2d3c4b5a6978' },
      id: stored.id,
    } as never)

    const changed = { ...learnerSentence, englishTranslation: 'I am not going.' }
    const { importRun } = await loadBundle(fake.payload, bundleOf([changed]), { now })

    expect(exampleCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(storedExample(fake, learnerSentence.importKey)).toMatchObject({
      english: { translation: "I'm not going." },
      meaningId: '0f1e2d3c4b5a6978',
      openImportConflict: true,
    })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({
        collection: 'examples',
        importKey: learnerSentence.importKey,
        incomingValues: expect.objectContaining({ english: { translation: 'I am not going.' } }),
        status: 'open',
        title: 'Ich gehe nicht.',
      }),
    ])
  })

  test('an example Wörter no longer has is archived, not deleted', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([learnerSentence, newsSentence]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([learnerSentence]), { now })

    expect(exampleCounts(importRun)).toMatchObject({ archived: 1, untouched: 1 })
    expect(storedExample(fake, newsSentence.importKey)).toMatchObject({
      archivedByImport: true,
      lifecycleStatus: 'archived',
    })
    expect(fake.docs('examples')).toHaveLength(2)
  })

  test('an example of a word that is not in the bundle stops the load', async () => {
    const fake = versionedFake()
    const orphan = { ...learnerSentence, importKey: 'laufen|verb|Ich laufe.', word: 'laufen|verb' }

    await expect(loadBundle(fake.payload, bundleOf([orphan]), { now })).rejects.toThrow(
      'Example laufen|verb|Ich laufe. needs the word laufen|verb, which is not loaded',
    )
  })

  test('the load logs how long each collection took, so the slow path can be measured (ADR 0003)', async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, bundleOf([learnerSentence]), { now })

    const lines = (fake.payload.logger.info as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(
      ([line]) => line,
    )
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^Loaded examples in \d+\.\d s: 1 in the bundle, 1 created, 0 updated, 0 untouched, 0 archived, 0 conflicts$/,
      ),
    )
    expect(lines).toContainEqual(expect.stringMatching(/^Loaded words in \d+\.\d s: 1 in the bundle, 1 created/))
  })

  describe('the same sentence as a learner and a news sentence (Sieger)', () => {
    const sieger: WorterWordRow = {
      article: 'der',
      batch: 9,
      cefr: 'B1',
      display: 'der Sieger',
      english: '["winner"]',
      gender: 'm',
      id: 5000,
      lemma: 'Sieger',
      pos: 'noun',
      rank: 5000,
    }
    const sentence = 'Es kann nur einen Sieger geben.'
    const learner: WorterExampleRow = {
      de: sentence,
      en: 'There can be only one winner.',
      id: 901,
      sort: 0,
      source: 'tatoeba',
      word_id: 5000,
    }
    const news: WorterExampleRow = {
      date: '2024-05-01',
      de: sentence,
      id: 902,
      sort: 1,
      source: 'leipzig-news',
      source_url: 'https://www.zeit.de/sport/1',
      word_id: 5000,
    }
    const prepared = (examples: WorterExampleRow[]) =>
      prepareBundle({
        databasePath: createWorterDatabase([sieger], { examples }),
        source: { sha256: 'b'.repeat(64), version: 'db-test' },
      })
    const idsByKind = (fake: Fake) =>
      Object.fromEntries(fake.docs('examples').map((doc) => [doc.kind, { id: doc.id, status: doc.lifecycleStatus }]))

    test('Wörter drops the learner sentence, then has it again: the news sentence stays the same document', async () => {
      const fake = versionedFake()
      await loadBundle(fake.payload, prepared([learner, news]), { now })
      const before = idsByKind(fake)

      const dropped = await loadBundle(fake.payload, prepared([news]), { now })

      expect(exampleCounts(dropped.importRun)).toMatchObject({ archived: 1, created: 0, untouched: 1, updated: 0 })
      expect(idsByKind(fake)).toEqual({
        'learner-sentence': { id: before['learner-sentence'].id, status: 'archived' },
        'news-sentence': { id: before['news-sentence'].id, status: 'active' },
      })

      const back = await loadBundle(fake.payload, prepared([news, { ...learner, sort: 2 }]), { now })

      expect(exampleCounts(back.importRun)).toMatchObject({ archived: 0, created: 0 })
      expect(idsByKind(fake)).toEqual({
        'learner-sentence': { id: before['learner-sentence'].id, status: 'active' },
        'news-sentence': { id: before['news-sentence'].id, status: 'active' },
      })
      expect(fake.docs('examples')).toHaveLength(2)
      // Three Wörter databases written to disk: over 2 s alone, over 5 s beside the Postgres tests.
    }, 30_000)
  })
})
