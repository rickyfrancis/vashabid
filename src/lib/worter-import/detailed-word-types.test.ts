// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import { loadBundle } from './load'
import { prepareBundle } from './prepare'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }
const now = () => new Date('2027-01-01T10:00:00.000Z')

const waehrend: WorterWordRow = {
  batch: 5,
  cefr: 'B1',
  display: 'während',
  lemma: 'während',
  pos: 'preposition',
  pos_de: '["Subjunktion", "Präposition"]',
  rank: 450,
}

const bundleOf = (word: WorterWordRow) => prepareBundle({ databasePath: createWorterDatabase([word]), source })
const detailedTypes = (word: Partial<WorterWordRow>) =>
  bundleOf({ ...waehrend, ...word }).collections.words[0].detailedWordTypes

describe('prepare: detailed word types (#236)', () => {
  test("keeps Wörter's detailed types in order; the main type, import key and slug stay", () => {
    expect(bundleOf(waehrend).collections.words[0]).toMatchObject({
      detailedWordTypes: ['subjunktion', 'praeposition'],
      importKey: 'während|preposition',
      slug: 'waehrend',
      wordType: 'preposition',
    })
  })

  test('keeps a single type that is more exact than the main type', () => {
    expect(detailedTypes({ lemma: 'deshalb', pos: 'adverb', pos_de: '["Konjunktionaladverb"]' })).toEqual(['konjunktionaladverb'])
  })

  test.each([
    ['only repeats the main type', 'preposition', '["Präposition"]'],
    ['only repeats the main type', 'noun', '["Substantiv"]'],
    ['is empty', 'verb', '[]'],
    ['is missing', 'verb', null],
  ])('a word whose list %s (%s %s) has none', (_, pos, pos_de) => {
    expect(detailedTypes({ pos, pos_de })).toBeUndefined()
  })

  test('stops on a detailed type Vashabid does not know', () => {
    expect(() => detailedTypes({ pos_de: '["Zirkumposition"]' })).toThrow(/detailed word type "Zirkumposition".*während/)
  })
})

describe('load: detailed word types (#236)', () => {
  test('a word imported before them is unedited: the import adds them as an update, then leaves the word', async () => {
    const before = createFakePayload({}, { versioned: ['words'] })
    await loadBundle(before.payload, bundleOf({ ...waehrend, pos_de: null }), { now })
    const [{ detailedWordTypes, ...stored }] = before.docs('words')
    expect(detailedWordTypes).toEqual([])
    const fake = createFakePayload({ words: [stored] }, { versioned: ['words'] })
    const words = (run: { counts?: { collection: string }[] | null }) => run.counts?.find((count) => count.collection === 'words')

    const first = await loadBundle(fake.payload, bundleOf(waehrend), { now })
    const second = await loadBundle(fake.payload, bundleOf(waehrend), { now })

    expect(words(first.importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(fake.docs('words')[0]).toMatchObject({ detailedWordTypes: ['subjunktion', 'praeposition'], edited: false, wordType: 'preposition' })
    expect(words(second.importRun)).toMatchObject({ conflicts: 0, untouched: 1, updated: 0 })
  })
})
