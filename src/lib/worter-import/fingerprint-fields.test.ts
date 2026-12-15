// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import type { ImportedCollection } from './imported-collection'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { loadImportedCollection } from './update-rules'
import { noWordMeasures } from './word-measures'

/**
 * A fingerprint records the imported fields it covers, so a field a later
 * version of the import adds (every content issue adds some) turns no stored
 * document into an import conflict: the edited check hashes the document over
 * the fields its fingerprint covers.
 */

interface Row {
  importKey: string
  name: string
  rank: number
  /** The field the second version of the import adds. */
  note?: null | string
  /** A group that gains a field in the second version. */
  figures?: { count: number; share?: null | number }
}

type Data = Record<string, unknown>

/** The import as it was: a name, a rank and a group with one figure. */
const before: ImportedCollection<Row> = {
  collection: 'words',
  createData: (row, references) => ({ ...before.updateData(row, references), importKey: row.importKey }),
  importedValues: (source) => ({
    figures: { count: (source.figures as Data | undefined)?.count ?? null },
    name: source.name ?? null,
    rank: source.rank ?? null,
  }),
  title: (doc) => String(doc.name ?? ''),
  updateData: (row) => ({ figures: { count: row.figures?.count ?? 0 }, name: row.name, rank: row.rank }),
}

/** The import with a new field (a note) and a new figure in the group (a share). */
const after: ImportedCollection<Row> = {
  ...before,
  createData: (row, references) => ({ ...after.updateData(row, references), importKey: row.importKey }),
  importedValues: (source) => {
    const figures = (source.figures ?? {}) as Data
    return {
      figures: { count: figures.count ?? null, share: figures.share ?? null },
      name: source.name ?? null,
      note: source.note ?? null,
      rank: source.rank ?? null,
    }
  },
  updateData: (row) => ({
    figures: { count: row.figures?.count ?? 0, share: row.figures?.share ?? null },
    name: row.name,
    note: row.note ?? null,
    rank: row.rank,
  }),
}

const options = { importKeyIDs: {}, worterVersion: 'db-test' }

const rows: Row[] = [
  { figures: { count: 5 }, importKey: 'a', name: 'Apfel', rank: 1 },
  { figures: { count: 7 }, importKey: 'b', name: 'Birne', rank: 2 },
  { figures: { count: 9 }, importKey: 'c', name: 'Kirsche', rank: 3 },
]

function stored(fake: ReturnType<typeof createFakePayload>, importKey: string) {
  const doc = fake.docs('words').find((candidate) => candidate.importKey === importKey)
  if (!doc) throw new Error(`No stored document ${importKey}`)
  return doc
}

/** The three rows, stored by the import as it was. */
async function importedBefore() {
  const fake = createFakePayload()
  await loadImportedCollection(fake.payload, before, rows, options)
  return fake
}

describe('fingerprints: adding an imported field', () => {
  test('a re-import with a new field updates every unedited document, no conflicts, and still reports an edited one', async () => {
    const fake = await importedBefore()
    // An editor changed Kirsche before the import gained its new field.
    await fake.payload.update({ collection: 'words', data: { name: 'Sauerkirsche' } as never, id: stored(fake, 'c').id })

    const result = await loadImportedCollection(
      fake.payload,
      after,
      rows.map((row) => ({ ...row, note: `${row.name}: a note` })),
      options,
    )

    expect(result.counts).toMatchObject({ conflicts: 1, updated: 2, untouched: 0 })
    expect(result.conflicts.map((conflict) => conflict.importKey)).toEqual(['c'])
    expect(stored(fake, 'a')).toMatchObject({ edited: false, note: 'Apfel: a note' })
    expect(stored(fake, 'c')).toMatchObject({ name: 'Sauerkirsche', openImportConflict: true })
    expect(stored(fake, 'c').note).toBeUndefined()

    // Re-fingerprinted over the new fields: the next import changes nothing.
    fake.spies.update.mockClear()
    const repeat = await loadImportedCollection(
      fake.payload,
      after,
      rows.map((row) => ({ ...row, note: `${row.name}: a note` })),
      options,
    )
    expect(repeat.counts).toMatchObject({ conflicts: 1, updated: 0, untouched: 2 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('a new figure in a group updates the document, not a conflict', async () => {
    const fake = await importedBefore()

    const result = await loadImportedCollection(
      fake.payload,
      after,
      rows.map((row) => ({ ...row, figures: { count: row.figures!.count, share: 0.5 } })),
      options,
    )

    expect(result.counts).toMatchObject({ conflicts: 0, updated: 3 })
    expect(stored(fake, 'b').figures).toEqual({ count: 7, share: 0.5 })
  })

  test('a new field Wörter leaves empty changes nothing: the document stays untouched', async () => {
    const fake = await importedBefore()
    fake.spies.update.mockClear()

    const result = await loadImportedCollection(fake.payload, after, rows, options)

    expect(result.counts).toMatchObject({ conflicts: 0, untouched: 3, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('an editor who filled the new field before the next import has edited the document', async () => {
    const fake = await importedBefore()
    await fake.payload.update({ collection: 'words', data: { note: 'my own note' } as never, id: stored(fake, 'a').id })

    const result = await loadImportedCollection(
      fake.payload,
      after,
      rows.map((row) => ({ ...row, note: `${row.name}: a note` })),
      options,
    )

    expect(result.conflicts.map((conflict) => conflict.importKey)).toEqual(['a'])
    expect(stored(fake, 'a')).toMatchObject({ note: 'my own note', openImportConflict: true })
  })
})

describe('fingerprints stored before they recorded their fields', () => {
  const measures = { ...noWordMeasures, coverageSpoken: 3.25, frequency: 1200, perMillion: 8000.5 }
  const sein: PreparedWord = {
    batch: 1,
    cefrEstimated: false,
    cefrLevel: 'A1',
    englishTerms: ['be', 'exist'],
    gender: null,
    headword: 'sein',
    importKey: 'sein|verb',
    lemma: 'sein',
    measures,
    rank: 2,
    slug: 'sein',
    usageLabels: ['colloquial'],
    wordType: 'verb',
  }
  /** sein's fingerprint as #18's import stored it (no measured figures yet). */
  const fingerprintOf18 = '269d7d5474d7f6688024759233e124e9973bae5a3be3715e9ec998a1be6c1874'
  /** sein's fingerprint as #27's import stored it (with these measured figures). */
  const fingerprintOf27 = '5827132baf28c6e52532cf87786276d832330b2838a00575b5f386b125259215'

  /** sein stored with a fingerprint and no recorded fields, as an earlier import left it. */
  async function storedBy(fingerprint: string, changes: Data = {}) {
    const imported = createFakePayload({}, { versioned: ['words'] })
    await loadBundle(imported.payload, preparedBundle({ words: [sein] }))
    const [doc] = imported.docs('words')
    const earlier: Data & { id: number } = { ...doc, importFingerprint: fingerprint, ...changes }
    delete earlier.importFingerprintFields
    return createFakePayload({ words: [earlier] }, { versioned: ['words'] })
  }

  test('a word imported before the measured figures (#18) gets them as an update, not a conflict', async () => {
    // The measured figures' columns came later: empty on the stored word.
    const fake = await storedBy(fingerprintOf18, { measures: { ...noWordMeasures } })

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [sein] }))

    expect(importRun.counts).toEqual(
      expect.arrayContaining([expect.objectContaining({ collection: 'words', conflicts: 0, updated: 1 })]),
    )
    expect(fake.docs('words')[0]).toMatchObject({ edited: false, measures })
  })

  test('a word imported with the measured figures (#27) is untouched: its fingerprint still holds', async () => {
    const fake = await storedBy(fingerprintOf27)
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [sein] }))

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(importRun.counts).toEqual(
      expect.arrayContaining([expect.objectContaining({ collection: 'words', untouched: 1 })]),
    )
  })

  test('an edited word imported before the measured figures is still reported as an import conflict', async () => {
    const fake = await storedBy(fingerprintOf18, { headword: 'sein (edited)', measures: { ...noWordMeasures } })

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [sein] }))

    expect(importRun.conflicts).toEqual([expect.objectContaining({ importKey: 'sein|verb' })])
    expect(fake.docs('words')[0]).toMatchObject({ headword: 'sein (edited)', measures: noWordMeasures })
  })

  test("the import's fingerprints are the ones earlier imports stored: the same hash for the same values", async () => {
    const fake = createFakePayload()

    await loadBundle(fake.payload, preparedBundle({ words: [sein] }))

    expect(fake.docs('words')[0].importFingerprint).toBe(fingerprintOf27)
  })
})

describe('batches and the CEFR milestones stored before fingerprints recorded their fields', () => {
  test('are untouched by the same Wörter version: their #27 fingerprints still hold', async () => {
    const bundle = preparedBundle(
      {
        batches: [
          { batch: 1, coverageSpoken: 61.5, coverageWritten: 40.25, gainSpoken: 61.5, gainWritten: 40.25, importKey: '1', words: 100 },
        ],
      },
      {
        'cefr-milestones': {
          importKey: 'cefr-milestones',
          milestones: [{ batch: 3, cefrLevel: 'A1', learntWords: 420, ratedWords: 800, share: 0.525 }],
        },
      },
    )
    const imported = createFakePayload()
    await loadBundle(imported.payload, bundle)
    const batches = imported.docs('batches').map((doc) => {
      const earlier: Data & { id: number } = { ...doc }
      delete earlier.importFingerprintFields
      return earlier
    })
    const fake = createFakePayload({ batches })
    const milestones = { ...imported.global('cefr-milestones') }
    delete milestones.importFingerprintFields
    fake.setGlobal('cefr-milestones', milestones)

    const { importRun } = await loadBundle(fake.payload, bundle)

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.spies.updateGlobal).not.toHaveBeenCalled()
    expect(importRun.counts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ collection: 'batches', untouched: 1 }),
        expect.objectContaining({ collection: 'cefr-milestones', untouched: 1 }),
      ]),
    )
  })
})
