// @vitest-environment node
import type { Word } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { WordService } from '../../features/words/service'
import { SearchRepository } from '../../features/search/repository'
import { SearchService } from '../../features/search/service'
import { createInMemoryFind } from '../../features/search/test-support/in-memory-find'
import { createFakePayload, type StoredDoc } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { loadBundle } from './load'
import { refreshSearchIndex } from './search-index'
import { preparedBundle } from './test-support/prepared-bundle'
import type { PreparedVerbForms } from './verb-forms'
import { noWordMeasures } from './word-measures'

const anfangenForms: PreparedVerbForms = {
  ablaut: 'ä – i – a',
  auxiliaries: ['haben'],
  auxiliaryNote: null,
  conjugation: [
    { form: 'fängt an', person: 'third-singular', tense: 'present' },
    { form: 'fing an', person: 'third-singular', tense: 'preterite' },
    { form: 'hat angefangen', person: 'third-singular', tense: 'perfect' },
  ],
  irregular: true,
  meaningPatterns: [],
  objectCases: [],
  partizip2: 'angefangen',
  praeteritum: 'fing an',
  prepositions: [],
  present3sg: 'fängt an',
  presentChange: 'ä',
  reflexive: null,
  reflexiveShare: null,
  reflexiveUse: null,
  separable: true,
  separablePrefix: 'an',
  strongClass: 7,
  transitivity: 'intransitive',
  verbType: 'strong',
}

const anfangen: PreparedWord = {
  batch: 3,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['begin', 'start'],
  gender: null,
  headword: 'anfangen',
  importKey: 'anfangen|verb',
  lemma: 'anfangen',
  measures: noWordMeasures,
  rank: 295,
  slug: 'anfangen',
  usageLabels: [],
  verb: anfangenForms,
  wordType: 'verb',
}

function versionedFake(initial: Parameters<typeof createFakePayload>[0] = {}) {
  return createFakePayload(initial, { versioned: ['gender-rules', 'words'] })
}

function stored(fake: ReturnType<typeof createFakePayload>, importKey: string): StoredDoc {
  const doc = fake.docs('words').find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored word ${importKey}`)
  return doc
}

function wordCounts(counts: unknown) {
  return ((counts ?? []) as { collection: string }[]).find((count) => count.collection === 'words')
}

/** Searches the stored words as the search page does. */
async function search(fake: ReturnType<typeof createFakePayload>, q: string): Promise<string[]> {
  const find = createInMemoryFind({ words: fake.docs('words') })
  const result = await new SearchService(
    new SearchRepository(find as never),
    { findForBrowse: async () => [] },
    new WordService(),
  ).getPage({ q })
  if (result.kind !== 'page') throw new Error('expected a page')
  return result.page.words.map((word) => word.slug)
}

describe('load: the search index', () => {
  test('every imported word can be found by its forms', async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, preparedBundle({ words: [anfangen] }))

    expect(await search(fake, 'fängt an')).toEqual(['anfangen'])
    expect(await search(fake, 'anzufangen')).toEqual(['anfangen'])
    expect(await search(fake, 'start')).toEqual(['anfangen'])
  })

  test('a word imported before the index gets it on the next import, untouched and with no version row', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [anfangen] }))
    const withoutIndex = { ...stored(fake, 'anfangen|verb') }
    delete withoutIndex.searchIndex
    const before = versionedFake({ words: [withoutIndex] })

    const { importRun } = await loadBundle(before.payload, preparedBundle({ words: [anfangen] }))

    expect(wordCounts(importRun.counts)).toMatchObject({ untouched: 1, updated: 0 })
    expect(before.spies.update).not.toHaveBeenCalled()
    expect(before.versions('words')).toEqual([])
    expect(await search(before, 'fängt an')).toEqual(['anfangen'])
  })

  test('a repeat import writes nothing when every index is current', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [anfangen] }))
    // As Postgres reads it back: every array row has an id.
    const doc = stored(fake, 'anfangen|verb')
    const index = doc.searchIndex as Record<string, { key: string }[]>
    const readBack = {
      ...doc,
      searchIndex: Object.fromEntries(
        Object.entries(index).map(([tier, rows]) => [tier, rows.map((row, i) => ({ ...row, id: `${tier}-${i}` }))]),
      ),
    }
    const again = versionedFake({ words: [readBack as StoredDoc] })

    await loadBundle(again.payload, preparedBundle({ words: [anfangen] }))

    expect(again.spies.update).not.toHaveBeenCalled()
    expect((again.payload.db.updateOne as unknown as { mock: { calls: unknown[] } }).mock.calls).toEqual([])
  })

  test("an edited word is found by the editor's forms, not Wörter's", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [anfangen] }))
    const doc = stored(fake, 'anfangen|verb') as unknown as Word
    // An editor's save (the save hook isn't modelled by the fake): a new
    // Präteritum, and the index as it was.
    const edited = {
      ...doc,
      verb: { ...doc.verb, conjugation: [{ form: 'fang an', person: 'third-singular', tense: 'preterite' }] },
    }
    const withEdit = versionedFake({ words: [edited as unknown as StoredDoc] })

    await loadBundle(withEdit.payload, preparedBundle({ words: [anfangen] }))

    expect(await search(withEdit, 'fang an')).toEqual(['anfangen'])
    expect(await search(withEdit, 'fing an')).toEqual(['anfangen'])
    expect(await search(withEdit, 'hat angefangen')).toEqual([])
  })

  test("the update rules' read of every stored word leaves the derived index out", async () => {
    // Over the full import the index is ~340,000 rows; read with every
    // stored word it ran a re-import out of memory.
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [anfangen] }))
    fake.spies.find.mockClear()

    await loadBundle(fake.payload, preparedBundle({ words: [anfangen] }))

    const storedReads = fake.spies.find.mock.calls
      .map(([options]) => options as { collection: string; draft?: boolean; limit?: number; select?: unknown })
      .filter((options) => options.collection === 'words' && options.draft === true && options.limit === undefined)
    // The index of every stored word (import key and lifecycle only), then the words in full a page at a
    // time, then the count check (import keys only).
    expect(storedReads).toEqual([
      expect.objectContaining({ select: { importKey: true, lifecycleStatus: true } }),
      expect.objectContaining({ select: { searchIndex: false } }),
      expect.objectContaining({ select: { importKey: true } }),
    ])
  })

  test("the import's refresh keeps the forms Wörter saw the word in (#24)", async () => {
    const mein: PreparedWord = {
      ...anfangen,
      englishTerms: ['my'],
      formsSeen: ['mein', 'meine', 'meinen', 'meinem'],
      headword: 'mein',
      importKey: 'mein|article-determiner',
      lemma: 'mein',
      rank: 60,
      slug: 'mein',
      verb: undefined,
      wordType: 'article-determiner',
    }
    const fake = versionedFake()

    await loadBundle(fake.payload, preparedBundle({ words: [mein] }))

    expect(await search(fake, 'meinen')).toEqual(['mein'])
    expect(await search(fake, 'meinem')).toEqual(['mein'])
  })

  test('the refresh indexes every stored word, one written in Vashabid too', async () => {
    const written = {
      _status: 'published',
      english: { meanings: [{ meaning: 'appointment' }] },
      headword: 'der Termin',
      id: 1,
      lemma: 'Termin',
      lifecycleStatus: 'active',
      noun: { cases: [{ form: 'die Termine', grammaticalCase: 'nominative', number: 'plural' }] },
      slug: 'der-termin',
      wordType: 'noun',
    }
    const fake = versionedFake({ words: [written] })

    expect(await refreshSearchIndex(fake.payload)).toBe(1)
    expect(await search(fake, 'Termine')).toEqual(['der-termin'])
  })
})
