// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBatch } from './batches'
import type { PreparedBundle } from './bundle'
import { loadBundle } from './load'

const batch1: PreparedBatch = {
  batch: 1,
  coverageSpoken: 61.7291,
  coverageWritten: 43.254,
  gainSpoken: 61.7291,
  gainWritten: 43.254,
  importKey: '1',
  words: 100,
}
const batch2: PreparedBatch = {
  batch: 2,
  coverageSpoken: 69.9714,
  coverageWritten: 48.9795,
  gainSpoken: 8.2423,
  gainWritten: 5.7255,
  importKey: '2',
  words: 100,
}

function bundleOf(batches: PreparedBatch[]): PreparedBundle {
  const bundle = {
    collections: { batches, words: [] },
    manifest: {
      counts: { batches: batches.length, words: 0 },
      sourceSha256: 'c'.repeat(64),
      worterVersion: 'db-test',
    },
  }
  return bundle as unknown as PreparedBundle
}

function batchCounts(fake: ReturnType<typeof createFakePayload>, run = -1) {
  const runs = fake.docs('import-runs') as unknown as { counts: { collection: string }[] }[]
  return runs.at(run)?.counts.find((count) => count.collection === 'batches')
}

describe('load: batches', () => {
  test('the first import creates each batch, active, with its measured figures and a fingerprint', async () => {
    const fake = createFakePayload()

    await loadBundle(fake.payload, bundleOf([batch1, batch2]))

    expect(fake.docs('batches')).toEqual([
      expect.objectContaining({
        batch: 1,
        coverageSpoken: 61.7291,
        coverageWritten: 43.254,
        edited: false,
        gainSpoken: 61.7291,
        gainWritten: 43.254,
        importFingerprint: expect.any(String),
        importKey: '1',
        lifecycleStatus: 'active',
        words: 100,
      }),
      expect.objectContaining({ batch: 2, importKey: '2' }),
    ])
    expect(batchCounts(fake)).toMatchObject({ created: 2, inBundle: 2, loaded: 2 })
  })

  test('a repeat import of the same batches leaves every batch untouched', async () => {
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf([batch1, batch2]))
    fake.spies.update.mockClear()

    await loadBundle(fake.payload, bundleOf([batch1, batch2]))

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(batchCounts(fake)).toMatchObject({ created: 0, untouched: 2, updated: 0 })
  })

  test('a batch whose figures Wörter changed is updated', async () => {
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf([batch1, batch2]))

    await loadBundle(
      fake.payload,
      bundleOf([batch1, { ...batch2, coverageSpoken: 70.01, gainSpoken: 8.28 }]),
    )

    expect(fake.docs('batches').find((batch) => batch.importKey === '2')).toMatchObject({
      coverageSpoken: 70.01,
      gainSpoken: 8.28,
    })
    expect(batchCounts(fake)).toMatchObject({ untouched: 1, updated: 1 })
  })

  test('a batch the Wörter version no longer has is archived, not deleted', async () => {
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf([batch1, batch2]))

    await loadBundle(fake.payload, bundleOf([batch1]))

    expect(fake.docs('batches').find((batch) => batch.importKey === '2')).toMatchObject({
      archivedByImport: true,
      lifecycleStatus: 'archived',
    })
    expect(batchCounts(fake)).toMatchObject({ archived: 1, untouched: 1 })
  })
})
