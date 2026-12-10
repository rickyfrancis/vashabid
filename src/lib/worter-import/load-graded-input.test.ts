// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle } from './bundle'
import type { PreparedGradedInputLink } from './graded-input-links'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

const nicosWeg: PreparedGradedInputLink = {
  account: 'optional',
  cefrMax: 'A1',
  cefrMin: 'A1',
  checkedDate: '2026-11-24',
  description: 'Video course for beginners.',
  free: true,
  fromBatch: 1,
  importKey: 'dw-nicos-weg-a1',
  kinds: ['video', 'text'],
  levelBy: 'publisher',
  licenseNote: '© Deutsche Welle.',
  maintained: 'complete',
  name: 'Nicos Weg A1',
  order: 0,
  publisher: 'Deutsche Welle',
  termsUrl: 'https://learngerman.dw.com/en/legal-notice/a-57667099',
  transcript: 'full',
  untilBatch: 15,
  url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
}
const easyGermanC1: PreparedGradedInputLink = {
  ...nicosWeg,
  cefrMax: 'C2',
  cefrMin: 'C1',
  fromBatch: 30,
  importKey: 'easy-german-c1',
  kinds: ['video'],
  name: 'Easy German: C1',
  order: 22,
  publisher: 'Easy German',
  termsUrl: null,
  untilBatch: null,
  url: 'https://www.youtube.com/playlist?list=c1',
}

function bundleOf(links: PreparedGradedInputLink[]): PreparedBundle {
  return preparedBundle({ 'graded-input-links': links })
}

const now = () => new Date('2026-12-10T10:00:00.000Z')

function versionedFake() {
  return createFakePayload({}, { versioned: ['graded-input-links'] })
}

type Fake = ReturnType<typeof createFakePayload>

function stored(fake: Fake, importKey: string) {
  const link = fake.docs('graded-input-links').find((doc) => doc.importKey === importKey)
  if (!link) throw new Error(`No stored graded-input link ${importKey}`)
  return link
}

function linkCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'graded-input-links')
}

describe('load: graded-input links', () => {
  test('the first import creates each link, published', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([nicosWeg, easyGermanC1]), { now })

    expect(stored(fake, 'dw-nicos-weg-a1')).toMatchObject({
      _status: 'published',
      account: 'optional',
      batches: { from: 1, until: 15 },
      cefr: { max: 'A1', min: 'A1' },
      checkedDate: '2026-11-24T12:00:00.000Z',
      description: 'Video course for beginners.',
      edited: false,
      free: true,
      kinds: ['video', 'text'],
      levelBy: 'publisher',
      licenseNote: '© Deutsche Welle.',
      lifecycleStatus: 'active',
      maintained: 'complete',
      name: 'Nicos Weg A1',
      order: 0,
      publisher: 'Deutsche Welle',
      termsUrl: 'https://learngerman.dw.com/en/legal-notice/a-57667099',
      transcript: 'full',
      url: 'https://learngerman.dw.com/en/nicos-weg/c-36519789',
    })
    expect(stored(fake, 'easy-german-c1')).toMatchObject({ batches: { from: 30, until: null }, termsUrl: null })
    expect(linkCounts(importRun)).toMatchObject({ created: 2, inBundle: 2, loaded: 2 })
  })

  test('a repeat import leaves every link untouched, also as Postgres returns the date', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([nicosWeg, easyGermanC1])
    await loadBundle(fake.payload, bundle, { now })
    const readBack = fake.docs('graded-input-links').map((doc) => ({ ...doc, checkedDate: '2026-11-24T12:00:00+00:00' }))
    const fresh = createFakePayload({ 'graded-input-links': readBack }, { versioned: ['graded-input-links'] })

    const { importRun } = await loadBundle(fresh.payload, bundle, { now })

    expect(linkCounts(importRun)).toMatchObject({ created: 0, untouched: 2, updated: 0 })
    expect(fresh.spies.update).not.toHaveBeenCalled()
  })

  test('a Wörter change to an unedited link updates it', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nicosWeg]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...nicosWeg, checkedDate: '2026-12-01', untilBatch: 20 }]), {
      now,
    })

    expect(linkCounts(importRun)).toMatchObject({ updated: 1 })
    expect(stored(fake, 'dw-nicos-weg-a1')).toMatchObject({ batches: { until: 20 }, checkedDate: '2026-12-01T12:00:00.000Z' })
  })

  test("an editor's change makes a link edited: a later Wörter change is an import conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nicosWeg]), { now })
    await fake.payload.update({
      collection: 'graded-input-links',
      data: { description: 'Nico arrives in Germany: a video course for beginners.' },
      id: stored(fake, 'dw-nicos-weg-a1').id,
    } as never)

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...nicosWeg, fromBatch: 2 }]), { now })

    expect(linkCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'dw-nicos-weg-a1')).toMatchObject({ batches: { from: 1 }, openImportConflict: true })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({ collection: 'graded-input-links', importKey: 'dw-nicos-weg-a1', title: 'Nicos Weg A1' }),
    ])
  })

  test('a link Wörter no longer has is archived, not deleted', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([nicosWeg, easyGermanC1]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([nicosWeg]), { now })

    expect(linkCounts(importRun)).toMatchObject({ archived: 1, untouched: 1 })
    expect(stored(fake, 'easy-german-c1')).toMatchObject({ archivedByImport: true, lifecycleStatus: 'archived' })
  })
})
