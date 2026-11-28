// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { readBundle } from '../../worter-import/bundle-files'
import { loadBundle } from '../../worter-import/load'
import type { PreparedWord } from '../../worter-import/bundle'
import { seedFixtureDirectory, seedFixtureWords } from './seedFixtureWords'
import { createFakePayload } from './test-support/fake-payload'

describe('seeding the words from the seed fixture', () => {
  test("loads batch 1's words and das Okay from the checked-in fixture through the Wörter import's load", async () => {
    const fake = createFakePayload()

    const summary = await seedFixtureWords(fake.payload)

    const words = fake.docs('words')
    expect(words).toHaveLength(101)
    expect(words.filter((word) => word.batch === 1)).toHaveLength(100)
    // A word without English terms, like 379 Wörter words.
    expect(words.find((word) => word.slug === 'das-okay')).toMatchObject({
      _status: 'published',
      batch: 6,
      english: { meanings: [] },
      rank: 529,
    })
    expect(words.find((word) => word.slug === 'machen')).toMatchObject({
      _status: 'published',
      headword: 'machen',
      importKey: 'machen|verb',
      rank: 41,
    })
    expect(fake.docs('import-runs')).toEqual([
      expect.objectContaining({
        worterVersion: readBundle(seedFixtureDirectory).manifest.worterVersion,
      }),
    ])
    expect(summary).toEqual({ created: 101, removedSeedWords: [], untouched: 0 })
  })

  test('replaces the old hand-written seed words and is a no-op the second time', async () => {
    const fake = createFakePayload({
      words: [
        { id: 1, slug: 'machen' },
        { id: 2, slug: 'der-termin' },
      ],
    })

    expect((await seedFixtureWords(fake.payload)).removedSeedWords).toEqual([
      'der-termin',
      'machen',
    ])
    expect(await seedFixtureWords(fake.payload)).toEqual({
      created: 0,
      removedSeedWords: [],
      untouched: 101,
    })
    expect(fake.docs('words')).toHaveLength(101)
  })

  test('over a database that holds the full import, archives nothing and leaves every word as it is', async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    // The full import: the fixture's words and the rest of Wörter.
    const fixture = readBundle(seedFixtureDirectory)
    const rest: PreparedWord = {
      ...fixture.collections.words[0],
      batch: 151,
      headword: 'der Zusammenhalt',
      importKey: 'Zusammenhalt|noun',
      lemma: 'Zusammenhalt',
      rank: 15_033,
      slug: 'der-zusammenhalt',
    }
    const fullImport = {
      ...fixture,
      collections: {
        ...fixture.collections,
        batches: [...fixture.collections.batches, { ...fixture.collections.batches[0], batch: 151, importKey: '151' }],
        words: [...fixture.collections.words, rest],
      },
      manifest: { ...fixture.manifest, subset: false },
    }
    await loadBundle(fake.payload, fullImport)
    const words = fake.docs('words').map((word) => structuredClone(word))
    const batches = fake.docs('batches').map((batch) => structuredClone(batch))
    fake.spies.update.mockClear()

    const summary = await seedFixtureWords(fake.payload)

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.docs('words')).toEqual(words)
    expect(fake.docs('batches')).toEqual(batches)
    expect(fake.docs('import-runs').at(-1)).toMatchObject({ archived: [] })
    expect(summary).toEqual({ created: 0, removedSeedWords: [], untouched: 101 })
  })
})
