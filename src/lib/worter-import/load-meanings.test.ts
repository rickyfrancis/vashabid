// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import { importFingerprint } from './fingerprint'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures, wordMeasuresValues } from './word-measures'

const machen: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['do', 'make'],
  gender: null,
  headword: 'machen',
  importKey: 'machen|verb',
  lemma: 'machen',
  measures: noWordMeasures,
  meanings: [
    {
      definitionGerman: 'tun, tätigen, handeln',
      englishGloss: 'to do, perform',
      englishTerms: ['do', 'perform'],
      homograph: null,
      meaningId: 'aaaaaaaaaaaaaaa1',
      qualifier: null,
      usageLabels: [],
    },
    {
      definitionGerman: 'koten oder urinieren',
      englishGloss: null,
      englishTerms: [],
      homograph: null,
      meaningId: 'aaaaaaaaaaaaaaa2',
      qualifier: null,
      usageLabels: ['euphemistic'],
    },
  ],
  rank: 41,
  slug: 'machen',
  synonyms: [
    { flagged: false, kind: 'synonym', linkedWord: 'tun|verb', meaningId: 'aaaaaaaaaaaaaaa1', term: 'tun', usageLabels: [] },
    { flagged: true, kind: 'synonym', linkedWord: null, meaningId: 'aaaaaaaaaaaaaaa1', term: 'werkeln', usageLabels: ['colloquial'] },
    { flagged: false, kind: 'synonym', linkedWord: null, meaningId: null, term: 'ableisten', usageLabels: [] },
    { flagged: false, kind: 'antonym', linkedWord: null, meaningId: 'aaaaaaaaaaaaaaa1', term: 'unterlassen', usageLabels: [] },
  ],
  topSynonyms: [
    { kind: 'synonym', linkedWord: 'tun|verb', term: 'tun', usageLabels: [] },
    { kind: 'antonym', linkedWord: null, term: 'unterlassen', usageLabels: [] },
  ],
  usageLabels: [],
  wordType: 'verb',
}

function without<T extends object>(value: T, ...keys: string[]): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key))) as Partial<T>
}

function bundleOf(words: PreparedWord[]): PreparedBundle {
  return preparedBundle({ words })
}

const now = () => new Date('2026-11-28T10:00:00.000Z')

function versionedFake(initial: Parameters<typeof createFakePayload>[0] = {}) {
  return createFakePayload(initial, { versioned: ['words'] })
}

function storedMachen(fake: ReturnType<typeof createFakePayload>) {
  const word = fake.docs('words').find((doc) => doc.importKey === 'machen|verb')
  if (!word) throw new Error('No stored machen')
  return word
}

type Row = Record<string, unknown>

/** What the run counted for words. */
function wordCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'words')
}

/** What Postgres returns: a row id on every array row, other key order. */
function withRowIDs(rows: unknown, prefix: string): Row[] {
  return ((rows as Row[] | undefined) ?? []).map((row, index) => {
    const withIDs: Row = { id: `${prefix}-${index}` }
    for (const [key, value] of Object.entries(row).reverse()) {
      withIDs[key] = Array.isArray(value) && typeof value[0] === 'object'
        ? withRowIDs(value, `${prefix}-${index}-${key}`)
        : value
    }
    return withIDs
  })
}

describe('load: meanings', () => {
  test("writes the word's meanings in order with their meaning ids, its synonyms and antonyms pointing at them, and its top synonyms", async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, bundleOf([machen]), { now })

    expect(storedMachen(fake)).toMatchObject({
      _status: 'published',
      meanings: [
        {
          definitionGerman: 'tun, tätigen, handeln',
          englishGloss: 'to do, perform',
          englishTerms: [{ term: 'do' }, { term: 'perform' }],
          homograph: null,
          meaningId: 'aaaaaaaaaaaaaaa1',
          qualifier: null,
          usageLabels: [],
        },
        { meaningId: 'aaaaaaaaaaaaaaa2', usageLabels: ['euphemistic'] },
      ],
      synonyms: [
        { flagged: false, kind: 'synonym', linkedWord: 'tun|verb', meaningId: 'aaaaaaaaaaaaaaa1', term: 'tun', usageLabels: [] },
        { flagged: true, kind: 'synonym', linkedWord: null, meaningId: 'aaaaaaaaaaaaaaa1', term: 'werkeln', usageLabels: ['colloquial'] },
        { flagged: false, kind: 'synonym', linkedWord: null, meaningId: null, term: 'ableisten', usageLabels: [] },
        { flagged: false, kind: 'antonym', linkedWord: null, meaningId: 'aaaaaaaaaaaaaaa1', term: 'unterlassen', usageLabels: [] },
      ],
      topSynonyms: [
        { kind: 'synonym', linkedWord: 'tun|verb', term: 'tun', usageLabels: [] },
        { kind: 'antonym', linkedWord: null, term: 'unterlassen', usageLabels: [] },
      ],
    })
  })

  test('a word with meanings as Postgres returns it (row ids, other key order) is unedited and untouched', async () => {
    const written = versionedFake()
    await loadBundle(written.payload, bundleOf([machen]), { now })
    const doc = storedMachen(written)
    const readBack = {
      ...doc,
      meanings: withRowIDs(doc.meanings, 'meaning'),
      synonyms: withRowIDs(doc.synonyms, 'synonym'),
      topSynonyms: withRowIDs(doc.topSynonyms, 'top'),
    }
    const fake = versionedFake({ words: [readBack] })

    const { importRun } = await loadBundle(fake.payload, bundleOf([machen]), { now })

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(wordCounts(importRun)).toMatchObject({ untouched: 1, updated: 0 })
  })

  test('a meaning Wörter changed on an unedited word is updated, keeping its meaning id', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([machen]), { now })
    const changed: PreparedWord = {
      ...machen,
      meanings: [{ ...machen.meanings![0], definitionGerman: 'tun, handeln' }, machen.meanings![1]],
    }

    const { importRun } = await loadBundle(fake.payload, bundleOf([changed]), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(storedMachen(fake).meanings).toMatchObject([
      { definitionGerman: 'tun, handeln', meaningId: 'aaaaaaaaaaaaaaa1' },
      { meaningId: 'aaaaaaaaaaaaaaa2' },
    ])
  })

  test("an editor's reorder makes the word edited: a later Wörter change is an import conflict, the order stays", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([machen]), { now })
    const stored = storedMachen(fake)
    const [first, second] = stored.meanings as Row[]
    await fake.payload.update({ collection: 'words', data: { meanings: [second, first] }, id: stored.id })
    const changed: PreparedWord = {
      ...machen,
      meanings: [{ ...machen.meanings![0], englishTerms: ['do'] }, machen.meanings![1]],
    }

    const { importRun } = await loadBundle(fake.payload, bundleOf([changed]), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect((storedMachen(fake).meanings as Row[]).map((meaning) => meaning.meaningId)).toEqual([
      'aaaaaaaaaaaaaaa2',
      'aaaaaaaaaaaaaaa1',
    ])
    const [conflict] = fake.docs('import-conflicts')
    expect(conflict.incomingValues).toMatchObject({
      meanings: [{ englishTerms: [{ term: 'do' }], meaningId: 'aaaaaaaaaaaaaaa1' }, { meaningId: 'aaaaaaaaaaaaaaa2' }],
    })
  })

  test('a word imported before meanings existed is unedited: the import adds its meanings as an update', async () => {
    const identity = without(machen, 'meanings', 'synonyms', 'topSynonyms') as PreparedWord
    const before = versionedFake()
    await loadBundle(before.payload, bundleOf([identity]), { now })
    const doc = storedMachen(before)
    // As #17/#18 stored it: no meaning fields, a fingerprint over identity only.
    const stored = without(doc, 'meanings', 'synonyms', 'topSynonyms') as typeof doc
    const fake = versionedFake({
      words: [{ ...stored, importFingerprint: importFingerprintOfIdentity(identity) }],
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([machen]), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(storedMachen(fake).meanings).toHaveLength(2)
  })

  const sport = { englishDescription: 'Sport', englishName: 'Sport', importKey: 'sport', name: 'Sport', slug: 'sport', sortOrder: 1 }
  const withTopic: PreparedWord = {
    ...machen,
    meanings: [{ ...machen.meanings![0], topics: ['sport'] }, machen.meanings![1]],
  }

  test('links a meaning to its topic tags (#235)', async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [sport], words: [withTopic] }), { now })

    const [tag] = fake.docs('topic-tags')
    expect((storedMachen(fake).meanings as Row[]).map((meaning) => meaning.topicTags)).toEqual([[tag.id], []])
    expect(storedMachen(fake).topicTags).toEqual([])
  })

  test('a word imported before meanings had topics is unedited: the import adds them as an update, then leaves it', async () => {
    const before = versionedFake()
    await loadBundle(before.payload, preparedBundle({ 'topic-tags': [sport], words: [machen] }), { now })
    const doc = storedMachen(before)
    // As the import before #235 stored it: no topics on a meaning.
    const stored = { ...doc, meanings: (doc.meanings as Row[]).map((meaning) => without(meaning, 'topicTags')) }
    const fake = versionedFake({ 'topic-tags': before.docs('topic-tags'), words: [stored] })
    const bundle = preparedBundle({ 'topic-tags': [sport], words: [withTopic] })

    const first = await loadBundle(fake.payload, bundle, { now })
    const second = await loadBundle(fake.payload, bundle, { now })

    expect(wordCounts(first.importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(storedMachen(fake).edited).toBe(false)
    expect(wordCounts(second.importRun)).toMatchObject({ conflicts: 0, untouched: 1, updated: 0 })
  })

  test("a topic an editor adds to a meaning makes the word edited", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [sport], words: [machen] }), { now })
    const stored = storedMachen(fake)
    const [first, second] = stored.meanings as Row[]
    const [tag] = fake.docs('topic-tags')

    await fake.payload.update({
      collection: 'words',
      data: { meanings: [{ ...first, topicTags: [tag.id] }, second] },
      id: stored.id,
    })

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ 'topic-tags': [sport], words: [withTopic] }), { now })
    expect(wordCounts(importRun)).toMatchObject({ updated: 0 })
    expect((storedMachen(fake).meanings as Row[])[0].topicTags).toEqual([tag.id])
  })
})

/** The fingerprint stored before #22: identity fields and measured figures (#18, #27). */
function importFingerprintOfIdentity(word: PreparedWord): string {
  return importFingerprint({
    batch: word.batch,
    cefrEstimated: word.cefrEstimated,
    cefrLevel: word.cefrLevel,
    englishTerms: word.englishTerms,
    gender: word.gender,
    headword: word.headword,
    lemma: word.lemma,
    measures: wordMeasuresValues(word.measures),
    rank: word.rank,
    usageLabels: word.usageLabels,
    wordType: word.wordType,
  })
}
