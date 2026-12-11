// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { OutsideLinkTemplate } from '@/features/outside-links/templates'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

const dwds: OutsideLinkTemplate = {
  kind: 'dictionary',
  licenseNote: 'Not open (free to view)',
  name: 'DWDS',
  note: 'Definitions, collocations, corpus examples, frequency curve.',
  shown: true,
  urlPattern: 'https://www.dwds.de/wb/{w}',
}
const youglish: OutsideLinkTemplate = {
  kind: 'video',
  licenseNote: 'Not open (free to use)',
  name: 'YouGlish',
  note: null,
  shown: true,
  urlPattern: 'https://youglish.com/pronounce/{w}/german',
}

const now = () => new Date('2026-12-11T10:00:00.000Z')
const bundleOf = (templates: OutsideLinkTemplate[]) =>
  preparedBundle({}, { 'outside-links': { importKey: 'outside-links', templates } })
const outsideLinkCounts = (importRun: Awaited<ReturnType<typeof loadBundle>>['importRun']) =>
  importRun.counts?.find((counts) => counts.collection === 'outside-links')

describe('load: the outside link templates', () => {
  test("fill the empty global with Wörter's templates, in order", async () => {
    const fake = createFakePayload()

    const { importRun } = await loadBundle(fake.payload, bundleOf([dwds, youglish]), { now })

    expect(fake.global('outside-links')).toMatchObject({ templates: [dwds, youglish] })
    expect(outsideLinkCounts(importRun)).toMatchObject({ created: 1, inBundle: 1, loaded: 1, updated: 0 })
  })

  test("once filled, editors own them: a later import changes nothing, whatever Wörter brings", async () => {
    const fake = createFakePayload()
    await loadBundle(fake.payload, bundleOf([dwds, youglish]), { now })
    const edited = { templates: [{ ...youglish, shown: false }] }
    fake.setGlobal('outside-links', edited)
    fake.spies.updateGlobal.mockClear()

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...dwds, note: 'Changed in Wörter' }, youglish]),
      { now },
    )

    expect(fake.global('outside-links')).toEqual(edited)
    expect(fake.spies.updateGlobal).not.toHaveBeenCalledWith(expect.objectContaining({ slug: 'outside-links' }))
    expect(outsideLinkCounts(importRun)).toMatchObject({ conflicts: 0, created: 0, untouched: 1, updated: 0 })
  })

  test('a bundle without templates leaves the empty global as it is', async () => {
    const fake = createFakePayload()

    const { importRun } = await loadBundle(fake.payload, bundleOf([]), { now })

    expect(fake.spies.updateGlobal).not.toHaveBeenCalledWith(expect.objectContaining({ slug: 'outside-links' }))
    expect(outsideLinkCounts(importRun)).toMatchObject({ created: 0, untouched: 1 })
  })
})
