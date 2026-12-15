// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import { importedExamples, type PreparedExample } from './examples'
import { fingerprintFields, importFingerprint } from './fingerprint'
import { loadBundle } from './load'
import { importedReadingPool, type PreparedReadingSentence } from './reading-pool'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

const gehen: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['go'],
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

const gretelen = {
  recordingAttributionUrl: 'https://tatoeba.org/en/user/profile/gretelen',
  recordingLicense: 'CC BY-NC 4.0',
  recordingSpeaker: 'gretelen',
}
const noCredit = { recordingAttributionUrl: null, recordingLicense: null, recordingSpeaker: null }

const example = (germanSentence: string, order: number, recording: Partial<PreparedExample> = {}): PreparedExample => ({
  englishTranslation: null,
  germanSentence,
  importKey: `gehen|verb|learner-sentence|${germanSentence}`,
  kind: 'learner-sentence',
  meaningId: null,
  newsArticleUrl: null,
  newsDate: null,
  order,
  otherWordsMaxBatch: 1,
  recordingUrl: null,
  ...noCredit,
  unknownWords: 0,
  word: 'gehen|verb',
  ...recording,
})
const recorded = example('Ich gehe nicht.', 0, {
  recordingUrl: 'https://tatoeba.org/audio/download/745993',
  ...gretelen,
})
const alsoRecorded = example('Wir gehen.', 1, { recordingUrl: 'https://tatoeba.org/audio/download/2', ...gretelen })
const silent = example('Ich geh nach Hause.', 2)

const reading: PreparedReadingSentence = {
  allWordsMaxBatch: 1,
  batch: 1,
  englishTranslation: null,
  germanSentence: 'Gehen wir?',
  importKey: '901',
  kind: 'learner-sentence',
  newWords: 1,
  order: 0,
  recordingUrl: 'https://tatoeba.org/audio/download/4751887',
  ...gretelen,
  unknownWords: 0,
}
const silentReading: PreparedReadingSentence = {
  ...reading,
  germanSentence: 'Geh!',
  importKey: '902',
  order: 1,
  recordingUrl: null,
  ...noCredit,
}

const bundle = preparedBundle({
  examples: [recorded, alsoRecorded, silent],
  'reading-pool': [reading, silentReading],
  words: [gehen],
})

type Fake = ReturnType<typeof createFakePayload>
type Data = Record<string, unknown>

const now = () => new Date('2026-12-15T10:00:00.000Z')
const load = (fake: Fake, prepared: PreparedBundle = bundle) => loadBundle(fake.payload, prepared, { now })

function stored(fake: Fake, collection: 'examples' | 'reading-pool', importKey: string) {
  const doc = fake.docs(collection).find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored ${collection} ${importKey}`)
  return doc
}

function counts(run: Awaited<ReturnType<typeof loadBundle>>, collection: string) {
  return run.importRun.counts?.find((entry: { collection: string }) => entry.collection === collection)
}

/** The database as the import before #54 left it: no credit fields, and fingerprints that know none. */
async function importedBefore(): Promise<Fake> {
  const current = createFakePayload()
  await load(current)
  const asBefore = (doc: Data, valuesOf: (source: Data) => Data) => {
    const { recordingAttributionUrl, recordingLicense, recordingSpeaker, ...rest } = doc
    const values = valuesOf(rest)
    for (const field of Object.keys(gretelen)) delete values[field]
    void [recordingAttributionUrl, recordingLicense, recordingSpeaker]
    return {
      ...rest,
      id: doc.id as number,
      importFingerprint: importFingerprint(values),
      importFingerprintFields: fingerprintFields(values),
    }
  }
  return createFakePayload(
    {
      examples: current.docs('examples').map((doc) => asBefore(doc, importedExamples.importedValues)),
      'reading-pool': current.docs('reading-pool').map((doc) => asBefore(doc, importedReadingPool.importedValues)),
      words: current.docs('words'),
    },
    { versioned: ['words', 'examples', 'reading-pool'] },
  )
}

describe('load: recording credits (#54)', () => {
  test('an example and a reading sentence store who speaks their recording, its license and the attribution link', async () => {
    const fake = createFakePayload()

    await load(fake)

    expect(stored(fake, 'examples', recorded.importKey)).toMatchObject(gretelen)
    expect(stored(fake, 'reading-pool', '901')).toMatchObject(gretelen)
    expect(stored(fake, 'examples', silent.importKey)).toMatchObject(noCredit)
    // The fingerprint covers the credit where there is one.
    const credit = Object.keys(gretelen)
    expect(stored(fake, 'examples', recorded.importKey).importFingerprintFields).toEqual(expect.arrayContaining(credit))
    expect(stored(fake, 'reading-pool', '901').importFingerprintFields).toEqual(expect.arrayContaining(credit))
  })

  test('the same bundle again changes nothing', async () => {
    const fake = createFakePayload()
    await load(fake)
    fake.spies.update.mockClear()

    const run = await load(fake)

    expect(counts(run, 'examples')).toMatchObject({ conflicts: 0, untouched: 3, updated: 0 })
    expect(counts(run, 'reading-pool')).toMatchObject({ conflicts: 0, untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('over content imported before, unedited recordings get their credit and sentences without one stay untouched', async () => {
    const fake = await importedBefore()

    const run = await load(fake)

    expect(counts(run, 'examples')).toMatchObject({ conflicts: 0, untouched: 1, updated: 2 })
    expect(counts(run, 'reading-pool')).toMatchObject({ conflicts: 0, untouched: 1, updated: 1 })
    expect(stored(fake, 'examples', recorded.importKey)).toMatchObject({ ...gretelen, edited: false })
    expect(stored(fake, 'reading-pool', '901')).toMatchObject({ ...gretelen, edited: false })
    // A version row per updated document, none for the others.
    expect(fake.versions('examples')).toHaveLength(2)
    expect(fake.versions('reading-pool')).toHaveLength(1)

    fake.spies.update.mockClear()
    const repeat = await load(fake)
    expect(counts(repeat, 'examples')).toMatchObject({ untouched: 3, updated: 0 })
    expect(counts(repeat, 'reading-pool')).toMatchObject({ untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('over an edited document imported before, the credit is an import conflict (ADR 0001)', async () => {
    const fake = await importedBefore()
    await fake.payload.update({
      collection: 'examples',
      data: { english: { translation: 'I am not going.' } },
      id: stored(fake, 'examples', recorded.importKey).id,
    } as never)

    const run = await load(fake)

    expect(counts(run, 'examples')).toMatchObject({ conflicts: 1, untouched: 1, updated: 1 })
    const edited = stored(fake, 'examples', recorded.importKey)
    expect(edited).toMatchObject({ english: { translation: 'I am not going.' }, openImportConflict: true })
    expect(edited.recordingSpeaker).toBeUndefined()
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({ importKey: recorded.importKey, incomingValues: expect.objectContaining(gretelen) }),
    ])
  })

  test("an editor's change to a credit makes the document edited: Wörter's next change is a conflict", async () => {
    const fake = createFakePayload()
    await load(fake)
    await fake.payload.update({
      collection: 'reading-pool',
      data: { recordingSpeaker: 'Gretel' },
      id: stored(fake, 'reading-pool', '901').id,
    } as never)

    const run = await load(
      fake,
      preparedBundle({ ...bundle.collections, 'reading-pool': [{ ...reading, order: 5 }, silentReading] }),
    )

    expect(counts(run, 'reading-pool')).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'reading-pool', '901')).toMatchObject({ order: 0, recordingSpeaker: 'Gretel' })
  })

  test('a bundle prepared before #54 loads its recordings without a credit', async () => {
    const fake = createFakePayload()
    const { recordingAttributionUrl, recordingLicense, recordingSpeaker, ...before } = recorded
    void [recordingAttributionUrl, recordingLicense, recordingSpeaker]

    await load(fake, preparedBundle({ examples: [before], words: [gehen] }))

    expect(stored(fake, 'examples', recorded.importKey)).toMatchObject({ ...noCredit, recordingUrl: recorded.recordingUrl })
  })
})
