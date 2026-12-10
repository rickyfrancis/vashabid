// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import { loadBundle } from './load'
import type { PreparedPhrase } from './phrases'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

const word = (lemma: string, wordType: PreparedWord['wordType'], rank: number): PreparedWord => ({
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: [],
  gender: null,
  headword: lemma,
  importKey: `${lemma}|${wordType}`,
  lemma,
  measures: noWordMeasures,
  rank,
  slug: lemma.toLowerCase(),
  usageLabels: [],
  wordType,
})
const es = word('es', 'pronoun', 6)
const mir = word('mir', 'pronoun', 40)
const leid: PreparedWord = {
  ...word('leid', 'adjective', 145),
  mainPhrase: { english: "I'm sorry", phrase: 'es tut mir leid' },
}

const sorry: PreparedPhrase = {
  englishTerms: ["I'm sorry"],
  example: {
    englishTranslation: "I'm sorry I'm late.",
    germanSentence: 'Es tut mir leid, dass ich zu spät bin.',
    kind: 'learner-sentence',
    sourceId: 1234,
  },
  germanNote: 'Entschuldigung',
  importKey: 'es tut mir leid',
  measures: { leipzigFrequency: 812, leipzigUnit: 'tut mir leid', match: 'sequence', sort: 33, tatoebaCount: 1500 },
  phrase: 'es tut mir leid',
  slug: 'es-tut-mir-leid',
  type: 'fixed-phrase',
  types: ['fixed-phrase', 'expression'],
  usageLabels: [],
  variants: ['tut mir leid'],
  words: [
    { headword: false, word: 'es|pronoun' },
    { headword: false, word: 'mir|pronoun' },
    { headword: true, word: 'leid|adjective' },
    { headword: false, word: 'leidtun|verb' },
  ],
}
const saying: PreparedPhrase = {
  englishTerms: [],
  example: null,
  germanNote: null,
  importKey: 'Mir nichts, dir nichts',
  measures: { leipzigFrequency: 0, leipzigUnit: null, match: 'window', sort: 899, tatoebaCount: 0 },
  phrase: 'Mir nichts, dir nichts',
  slug: 'mir-nichts-dir-nichts',
  type: 'saying',
  types: ['saying'],
  usageLabels: ['outdated'],
  variants: [],
  words: [{ headword: false, word: 'mir|pronoun' }],
}

function bundleOf(phrases: PreparedPhrase[], words: PreparedWord[] = [es, mir, leid]): PreparedBundle {
  return preparedBundle({ phrases, words })
}

const now = () => new Date('2026-12-10T10:00:00.000Z')

function versionedFake() {
  return createFakePayload({}, { versioned: ['words', 'phrases'] })
}

type Fake = ReturnType<typeof createFakePayload>

function stored(fake: Fake, importKey: string) {
  const phrase = fake.docs('phrases').find((doc) => doc.importKey === importKey)
  if (!phrase) throw new Error(`No stored phrase ${importKey}`)
  return phrase
}

function phraseCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'phrases')
}

describe('load: phrases', () => {
  test('the first import creates each phrase, published, its words linked by stored id', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sorry, saying]), { now })

    const idOf = (importKey: string) => fake.docs('words').find((doc) => doc.importKey === importKey)?.id
    expect(stored(fake, 'es tut mir leid')).toMatchObject({
      _status: 'published',
      edited: false,
      english: { terms: [{ term: "I'm sorry" }] },
      example: {
        englishTranslation: "I'm sorry I'm late.",
        germanSentence: 'Es tut mir leid, dass ich zu spät bin.',
        kind: 'learner-sentence',
        sourceId: 1234,
      },
      germanNote: 'Entschuldigung',
      importFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      lifecycleStatus: 'active',
      measures: { leipzigFrequency: 812, leipzigUnit: 'tut mir leid', match: 'sequence', sort: 33, tatoebaCount: 1500 },
      phrase: 'es tut mir leid',
      slug: 'es-tut-mir-leid',
      type: 'fixed-phrase',
      types: ['fixed-phrase', 'expression'],
      usageLabels: [],
      variants: [{ variant: 'tut mir leid' }],
      // leidtun is not in the bundle: left out.
      words: [
        { headword: false, word: idOf('es|pronoun') },
        { headword: false, word: idOf('mir|pronoun') },
        { headword: true, word: idOf('leid|adjective') },
      ],
    })
    expect(stored(fake, 'Mir nichts, dir nichts')).toMatchObject({
      example: { englishTranslation: null, germanSentence: null, kind: null, sourceId: null },
      usageLabels: ['outdated'],
    })
    expect(phraseCounts(importRun)).toMatchObject({ created: 2, inBundle: 2, loaded: 2, untouched: 0 })
    expect(fake.versions('phrases')).toHaveLength(2)
  })

  test('a repeat import of the same bundle leaves every phrase untouched', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([sorry, saying])
    await loadBundle(fake.payload, bundle, { now })
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(phraseCounts(importRun)).toMatchObject({ created: 0, untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(fake.versions('phrases')).toHaveLength(2)
  })

  test('a Wörter change to an unedited phrase updates it, with a version row; the slug stays', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sorry]), { now })

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...sorry, measures: { ...sorry.measures, sort: 30 }, slug: 'tut-mir-leid', variants: [] }]),
      { now },
    )

    expect(phraseCounts(importRun)).toMatchObject({ updated: 1 })
    expect(stored(fake, 'es tut mir leid')).toMatchObject({
      edited: false,
      measures: { sort: 30 },
      slug: 'es-tut-mir-leid',
      variants: [],
    })
    expect(fake.versions('phrases')).toHaveLength(2)
  })

  test("an editor's change makes a phrase edited: a later Wörter change is an import conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sorry]), { now })
    await fake.payload.update({
      collection: 'phrases',
      data: { germanNote: 'Entschuldigung, Bedauern' },
      id: stored(fake, 'es tut mir leid').id,
    } as never)

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...sorry, englishTerms: ['I am sorry'] }]), {
      now,
    })

    expect(phraseCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'es tut mir leid')).toMatchObject({
      english: { terms: [{ term: "I'm sorry" }] },
      germanNote: 'Entschuldigung, Bedauern',
      openImportConflict: true,
    })
    expect(fake.docs('import-conflicts')).toEqual([
      expect.objectContaining({
        collection: 'phrases',
        importKey: 'es tut mir leid',
        incomingValues: expect.objectContaining({ english: { terms: [{ term: 'I am sorry' }] } }),
        status: 'open',
        title: 'es tut mir leid',
      }),
    ])
  })

  test('a phrase Wörter no longer has is archived, not deleted', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sorry, saying]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sorry]), { now })

    expect(phraseCounts(importRun)).toMatchObject({ archived: 1, untouched: 1 })
    expect(stored(fake, 'Mir nichts, dir nichts')).toMatchObject({ archivedByImport: true, lifecycleStatus: 'archived' })
    expect(fake.docs('phrases')).toHaveLength(2)
  })

  test('a word a later import brings links into the phrases that contain it: they are updated', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sorry]), { now })
    const leidtun = word('leidtun', 'verb', 6012)

    const { importRun } = await loadBundle(fake.payload, bundleOf([sorry], [es, mir, leid, leidtun]), { now })

    expect(phraseCounts(importRun)).toMatchObject({ updated: 1 })
    const idOf = (importKey: string) => fake.docs('words').find((doc) => doc.importKey === importKey)?.id
    expect(stored(fake, 'es tut mir leid').words).toContainEqual({ headword: false, word: idOf('leidtun|verb') })
  })
})

describe('load: phrase slugs across imports', () => {
  const slugs = (fake: Fake) => fake.docs('phrases').map((doc) => doc.slug)

  test("Wörter renames a phrase (a new import key): the new one gets a free slug, the archived one keeps its own", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sorry]), { now })
    const renamed: PreparedPhrase = { ...sorry, importKey: 'Es tut mir leid', phrase: 'Es tut mir leid' }

    const { importRun } = await loadBundle(fake.payload, bundleOf([renamed]), { now })

    expect(phraseCounts(importRun)).toMatchObject({ archived: 1, conflicts: 0, created: 1 })
    expect(stored(fake, 'es tut mir leid').slug).toBe('es-tut-mir-leid')
    expect(stored(fake, 'Es tut mir leid').slug).toBe('es-tut-mir-leid-2')
    expect(new Set(slugs(fake)).size).toBe(slugs(fake).length)
  })

  test('a stored phrase keeps its slug when the bundle gives it to a new, more frequent phrase', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sorry]), { now })
    const newer: PreparedPhrase = {
      ...sorry,
      importKey: 'Es tut mir leid!',
      measures: { ...sorry.measures, sort: 10 },
      phrase: 'Es tut mir leid!',
    }

    await loadBundle(fake.payload, bundleOf([newer, { ...sorry, slug: 'es-tut-mir-leid-2' }]), { now })

    expect(stored(fake, 'es tut mir leid').slug).toBe('es-tut-mir-leid')
    expect(stored(fake, 'Es tut mir leid!').slug).toBe('es-tut-mir-leid-2')
    expect(new Set(slugs(fake)).size).toBe(slugs(fake).length)
  })

  test("a new phrase's slug skips every stored slug, the archived ones' too", async () => {
    const fake = versionedFake()
    const second: PreparedPhrase = { ...saying, importKey: 'Es tut mir Leid', phrase: 'Es tut mir Leid', slug: 'es-tut-mir-leid-2' }
    await loadBundle(fake.payload, bundleOf([sorry, second]), { now })
    const third: PreparedPhrase = { ...sorry, importKey: 'ES TUT MIR LEID', phrase: 'ES TUT MIR LEID' }

    await loadBundle(fake.payload, bundleOf([third]), { now })

    expect(stored(fake, 'ES TUT MIR LEID').slug).toBe('es-tut-mir-leid-3')
    expect(new Set(slugs(fake)).size).toBe(slugs(fake).length)
  })
})

describe("load: a word's main phrase", () => {
  test('is stored on the word, and a repeat import leaves the word untouched', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([sorry])
    await loadBundle(fake.payload, bundle, { now })
    const storedWord = (importKey: string) => fake.docs('words').find((doc) => doc.importKey === importKey)

    expect(storedWord('leid|adjective')).toMatchObject({
      mainPhrase: { english: "I'm sorry", phrase: 'es tut mir leid' },
    })
    expect(storedWord('mir|pronoun')?.mainPhrase).toEqual({ english: null, phrase: null })

    fake.spies.update.mockClear()
    const { importRun } = await loadBundle(fake.payload, bundle, { now })
    expect(importRun.counts?.find((counts) => counts.collection === 'words')).toMatchObject({ untouched: 3 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test("an editor's English alone on a word without a main phrase marks it edited: Wörter's next change is a conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([], [es]), { now })
    await fake.payload.update({
      collection: 'words',
      data: { mainPhrase: { english: 'it is', phrase: null } },
      id: fake.docs('words').find((doc) => doc.importKey === 'es|pronoun')?.id,
    } as never)

    const { importRun } = await loadBundle(fake.payload, bundleOf([], [{ ...es, englishTerms: ['it'] }]), { now })

    expect(importRun.counts?.find((counts) => counts.collection === 'words')).toMatchObject({
      conflicts: 1,
      updated: 0,
    })
    expect(fake.docs('words').find((doc) => doc.importKey === 'es|pronoun')).toMatchObject({
      mainPhrase: { english: 'it is', phrase: null },
      openImportConflict: true,
    })
  })

  test("a word imported before main phrases gets Wörter's as an update; one without keeps its fingerprint", async () => {
    const fake = versionedFake()
    const before = (prepared: PreparedWord): PreparedWord => {
      const { mainPhrase, ...rest } = prepared
      void mainPhrase
      return rest
    }
    await loadBundle(fake.payload, bundleOf([], [before(es), before(leid)]), { now })
    const fingerprintOfEs = fake.docs('words').find((doc) => doc.importKey === 'es|pronoun')?.importFingerprint

    const { importRun } = await loadBundle(fake.payload, bundleOf([], [{ ...es, mainPhrase: null }, leid]), { now })

    expect(importRun.counts?.find((counts) => counts.collection === 'words')).toMatchObject({
      conflicts: 0,
      untouched: 1,
      updated: 1,
    })
    const words = fake.docs('words')
    expect(words.find((doc) => doc.importKey === 'leid|adjective')).toMatchObject({
      edited: false,
      mainPhrase: { english: "I'm sorry", phrase: 'es tut mir leid' },
    })
    expect(words.find((doc) => doc.importKey === 'es|pronoun')?.importFingerprint).toBe(fingerprintOfEs)
  })
})
