// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle } from './bundle'
import type { PreparedCefrMilestones } from './cefr-milestones'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

const milestones: PreparedCefrMilestones = {
  importKey: 'cefr-milestones',
  milestones: [
    { batch: 15, cefrLevel: 'A1', learntWords: 754, ratedWords: 1467, share: 0.514 },
    { batch: 20, cefrLevel: 'A2', learntWords: 1234, ratedWords: 2405, share: 0.5131 },
  ],
}

function bundleOf(cefrMilestones: PreparedCefrMilestones): PreparedBundle {
  return preparedBundle({}, { 'cefr-milestones': cefrMilestones })
}

async function load(fake: ReturnType<typeof createFakePayload>, bundle: PreparedBundle) {
  const { importRun } = await loadBundle(fake.payload, bundle)
  return importRun.counts?.find((count) => count.collection === 'cefr-milestones')
}

describe('load: the CEFR milestones global', () => {
  test('the first import writes every milestone with a fingerprint, unedited', async () => {
    const fake = createFakePayload()

    const counts = await load(fake, bundleOf(milestones))

    expect(fake.global('cefr-milestones')).toMatchObject({
      edited: false,
      importFingerprint: expect.any(String),
      milestones: milestones.milestones,
      openImportConflict: false,
    })
    expect(counts).toMatchObject({ created: 1, inBundle: 1, loaded: 1 })
  })

  test('a repeat import of the same milestones writes nothing', async () => {
    const fake = createFakePayload()
    await load(fake, bundleOf(milestones))
    fake.spies.updateGlobal.mockClear()

    // As Postgres gives the global back: array rows with ids.
    const counts = await load(fake, bundleOf(milestones))

    expect(fake.spies.updateGlobal).not.toHaveBeenCalled()
    expect(counts).toMatchObject({ created: 0, untouched: 1, updated: 0 })
  })

  test('stored milestones read back with row ids are unedited', async () => {
    const fake = createFakePayload()
    await load(fake, bundleOf(milestones))
    const stored = fake.global('cefr-milestones') as { milestones: object[] }
    fake.setGlobal('cefr-milestones', {
      ...stored,
      milestones: stored.milestones.map((row, index) => ({ ...row, id: `row-${index}` })),
    })

    const counts = await load(fake, bundleOf(milestones))

    expect(counts).toMatchObject({ conflicts: 0, untouched: 1 })
  })

  test('milestones Wörter changed are updated, with a fresh fingerprint', async () => {
    const fake = createFakePayload()
    await load(fake, bundleOf(milestones))
    const before = fake.global('cefr-milestones')?.importFingerprint

    const moved = {
      ...milestones,
      milestones: [{ ...milestones.milestones[0], batch: 16 }, milestones.milestones[1]],
    }
    const counts = await load(fake, bundleOf(moved))

    expect(fake.global('cefr-milestones')).toMatchObject({
      milestones: moved.milestones,
      openImportConflict: false,
    })
    expect(fake.global('cefr-milestones')?.importFingerprint).not.toBe(before)
    expect(counts).toMatchObject({ untouched: 0, updated: 1 })
  })

  test('edited milestones Wörter changed are left as they are and counted as an import conflict', async () => {
    const fake = createFakePayload()
    await load(fake, bundleOf(milestones))
    const stored = fake.global('cefr-milestones') as { milestones: object[] }
    const edited = [{ ...stored.milestones[0], batch: 14 }, stored.milestones[1]]
    fake.setGlobal('cefr-milestones', { ...stored, milestones: edited })

    const moved = {
      ...milestones,
      milestones: [{ ...milestones.milestones[0], batch: 16 }, milestones.milestones[1]],
    }
    const counts = await load(fake, bundleOf(moved))

    expect(fake.global('cefr-milestones')).toMatchObject({
      edited: true,
      milestones: edited,
      openImportConflict: true,
    })
    expect(counts).toMatchObject({ conflicts: 1, loaded: 1, updated: 0 })
  })

  test('edited milestones Wörter did not change are untouched, not a conflict', async () => {
    const fake = createFakePayload()
    await load(fake, bundleOf(milestones))
    const stored = fake.global('cefr-milestones') as { milestones: object[] }
    fake.setGlobal('cefr-milestones', {
      ...stored,
      milestones: [{ ...stored.milestones[0], batch: 14 }, stored.milestones[1]],
    })

    const counts = await load(fake, bundleOf(milestones))

    expect(counts).toMatchObject({ conflicts: 0, untouched: 1 })
    expect(fake.global('cefr-milestones')).toMatchObject({ openImportConflict: false })
  })
})
