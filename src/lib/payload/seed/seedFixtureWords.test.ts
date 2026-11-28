// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { readBundle } from '../../worter-import/bundle-files'
import { seedFixtureDirectory, seedFixtureWords } from './seedFixtureWords'
import { createFakePayload } from './test-support/fake-payload'

describe('seeding the words from the seed fixture', () => {
  test("loads batch 1's words and das Okay from the checked-in fixture through the Wörter import's load", async () => {
    const fake = createFakePayload()

    const summary = await seedFixtureWords(fake.payload)

    const words = fake.docs('words')
    expect(words).toHaveLength(105)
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
    // The nouns #20 shows, and every gender rule.
    expect(words.find((word) => word.slug === 'die-frau')).toMatchObject({
      noun: { cases: expect.arrayContaining([{ form: 'den Frauen', grammaticalCase: 'dative', number: 'plural' }]) },
      pluralForm: 'Frauen',
    })
    const chen = fake.docs('gender-rules').find((rule) => rule.importKey === '-chen')
    expect(words.find((word) => word.slug === 'das-maedchen')).toMatchObject({
      noun: { genderException: false, genderRule: chen?.id },
    })
    expect(words.find((word) => word.slug === 'der-moment')).toMatchObject({
      noun: { genderException: true },
    })
    // The verbs #21 shows: gehen (batch 1) and sich freuen (rank 387).
    expect(words.find((word) => word.slug === 'gehen')).toMatchObject({
      verb: {
        auxiliaries: ['sein'],
        conjugation: expect.arrayContaining([
          { form: 'ist gegangen', person: 'third-singular', tense: 'perfect' },
        ]),
        partizip2: 'gegangen',
        praeteritum: 'ging',
      },
    })
    expect(words.find((word) => word.slug === 'freuen')).toMatchObject({
      batch: 4,
      verb: { reflexive: 'accusative', reflexiveUse: 'often' },
    })
    expect(fake.docs('gender-rules')).toHaveLength(30)
    expect(fake.docs('import-runs')).toEqual([
      expect.objectContaining({
        worterVersion: readBundle(seedFixtureDirectory).manifest.worterVersion,
      }),
    ])
    expect(summary).toEqual({ created: 105, removedSeedWords: [], untouched: 0 })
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
      untouched: 105,
    })
    expect(fake.docs('words')).toHaveLength(105)
  })
})
