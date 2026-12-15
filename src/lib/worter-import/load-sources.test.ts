// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import { loadBundle } from './load'
import { prepareBundle } from './prepare'
import { createWorterDatabase } from './test-support/worter-database'
import { insertSources, type WorterSourceRow } from './test-support/worter-sources'

const ding: WorterSourceRow = {
  attribution: 'Frank Richter, TU Chemnitz (Ding)',
  license: 'GPL-2.0-or-later',
  name: 'Ding de-en dictionary (devel 2026-11-10)',
  url: 'https://dict.zero-g.net/',
}
const tatoeba: WorterSourceRow = {
  attribution: 'Tatoeba contributors',
  license: 'CC BY 2.0 FR',
  name: 'Tatoeba',
  url: 'https://tatoeba.org/',
}
const odenet: WorterSourceRow = {
  attribution: 'Melanie Siegel and Francis Bond (2021)',
  license: 'CC BY-SA 4.0',
  name: 'OdeNet v1.4 (Offenes Deutsches WordNet)',
  url: 'https://github.com/hdaSprachtechnologie/odenet',
}

type Fake = ReturnType<typeof createFakePayload>

const newFake = () => createFakePayload({}, { versioned: ['sources'] })

/** Imports a Wörter version that holds these sources, as `import:worter` does. */
async function importWorter(fake: Fake, rows: readonly WorterSourceRow[], version = 'db-1') {
  const databasePath = createWorterDatabase([])
  insertSources(databasePath, rows)
  const bundle = prepareBundle({ databasePath, source: { sha256: 'a'.repeat(64), version } })
  fake.spies.create.mockClear()
  fake.spies.update.mockClear()
  const { importRun } = await loadBundle(fake.payload, bundle, { now: () => new Date('2026-12-15T10:00:00.000Z') })
  return importRun.counts?.find((counts) => counts.collection === 'sources')
}

function stored(fake: Fake, importKey: string) {
  const source = fake.docs('sources').find((doc) => doc.importKey === importKey)
  if (!source) throw new Error(`No stored source ${importKey}`)
  return source
}

const edit = (fake: Fake, importKey: string, data: Record<string, unknown>) =>
  fake.payload.update({ collection: 'sources', data, id: stored(fake, importKey).id } as never)

describe('load: sources', () => {
  test('the first import creates each source, published', async () => {
    const fake = newFake()

    expect(await importWorter(fake, [ding, tatoeba])).toMatchObject({ created: 2, inBundle: 2, loaded: 2 })
    expect(stored(fake, 'ding-de-en-dictionary-devel')).toMatchObject({
      _status: 'published',
      attribution: 'Frank Richter, TU Chemnitz (Ding)',
      edited: false,
      license: 'GPL-2.0-or-later',
      lifecycleStatus: 'active',
      name: 'Ding de-en dictionary (devel 2026-11-10)',
      order: 1,
      url: 'https://dict.zero-g.net/',
    })
  })

  test('the same version again changes nothing', async () => {
    const fake = newFake()
    await importWorter(fake, [ding, tatoeba])

    expect(await importWorter(fake, [ding, tatoeba])).toMatchObject({ created: 0, untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('a later Wörter version adds a source, changes one and drops one', async () => {
    const fake = newFake()
    await importWorter(fake, [tatoeba, ding])

    const refreshed = { ...tatoeba, license: 'CC BY 4.0' }
    expect(await importWorter(fake, [refreshed, odenet], 'db-2')).toMatchObject({ archived: 1, created: 1, updated: 1 })

    expect(stored(fake, 'tatoeba')).toMatchObject({ license: 'CC BY 4.0', lifecycleStatus: 'active' })
    expect(stored(fake, 'odenet-offenes-deutsches-wordnet')).toMatchObject({ lifecycleStatus: 'active', order: 2 })
    expect(stored(fake, 'ding-de-en-dictionary-devel')).toMatchObject({
      archivedByImport: true,
      lifecycleStatus: 'archived',
    })
  })

  test('a source refreshed under a new date is updated, not added beside the old one', async () => {
    const fake = newFake()
    await importWorter(fake, [ding])

    const refreshed = { ...ding, name: 'Ding de-en dictionary (devel 2027-02-01)' }
    expect(await importWorter(fake, [refreshed], 'db-2')).toMatchObject({ archived: 0, created: 0, updated: 1 })
    expect(fake.docs('sources')).toHaveLength(1)
    expect(stored(fake, 'ding-de-en-dictionary-devel').name).toBe('Ding de-en dictionary (devel 2027-02-01)')
  })

  test('a source Wörter renames is a new source, and the old one is archived, so it leaves the page', async () => {
    const fake = newFake()
    await importWorter(fake, [ding, tatoeba])

    const renamed = { ...ding, name: 'Beolingus, TU Chemnitz' }
    expect(await importWorter(fake, [renamed, tatoeba], 'db-2')).toMatchObject({ archived: 1, created: 1, untouched: 1 })
    expect(stored(fake, 'beolingus-tu-chemnitz').lifecycleStatus).toBe('active')
    expect(stored(fake, 'ding-de-en-dictionary-devel').lifecycleStatus).toBe('archived')
  })

  test("an editor's change stays: Wörter's next change to that source is an import conflict (ADR 0001)", async () => {
    const fake = newFake()
    await importWorter(fake, [ding, tatoeba])
    await edit(fake, 'tatoeba', { attribution: 'The contributors of Tatoeba' })

    expect(await importWorter(fake, [ding, { ...tatoeba, license: 'CC BY 4.0' }], 'db-2')).toMatchObject({
      conflicts: 1,
      untouched: 1,
      updated: 0,
    })
    expect(stored(fake, 'tatoeba')).toMatchObject({
      attribution: 'The contributors of Tatoeba',
      license: 'CC BY 2.0 FR',
      openImportConflict: true,
    })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({ collection: 'sources', importKey: 'tatoeba', title: 'Tatoeba' }),
    ])
  })
})
