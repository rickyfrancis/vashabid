// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload, type StoredDoc } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle, PreparedWord } from './bundle'
import type { PreparedGenderRule } from './gender-rules'
import { importFingerprint } from './fingerprint'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'
import { importedWords } from './words'

const ung: PreparedGenderRule = {
  article: 'die',
  ending: '-ung',
  examples: 'die Ordnung, die Ahnung',
  exceptionsExample: 'der Hornung',
  families: 1838,
  familyExceptions: 8,
  importKey: '-ung',
  listedOnWikipedia: true,
  listWordExceptions: 0,
  listWords: 570,
  note: 'nouns from verbs: die Zeitung, die Wohnung',
  nouns: 5332,
  reliability: 0.996,
  typeReliability: 0.998,
}

const chen: PreparedGenderRule = {
  ...ung,
  article: 'das',
  ending: '-chen',
  examples: 'das Mädchen, das Schätzchen',
  importKey: '-chen',
  note: 'diminutives',
  reliability: 0.971,
}

const sein: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['be'],
  gender: null,
  headword: 'sein',
  importKey: 'sein|verb',
  lemma: 'sein',
  measures: noWordMeasures,
  rank: 2,
  slug: 'sein',
  usageLabels: [],
  wordType: 'verb',
}

const ordnungIdentity: PreparedWord = {
  batch: 3,
  cefrEstimated: false,
  cefrLevel: 'A2',
  englishTerms: ['order'],
  gender: 'die',
  headword: 'die Ordnung',
  importKey: 'Ordnung|noun',
  lemma: 'Ordnung',
  measures: noWordMeasures,
  rank: 212,
  slug: 'die-ordnung',
  usageLabels: [],
  wordType: 'noun',
}

const ordnung: PreparedWord = {
  ...ordnungIdentity,
  noun: {
    allArticles: ['die'],
    article: 'die',
    cases: [
      { form: 'die Ordnung', grammaticalCase: 'nominative', number: 'singular' },
      { form: 'die Ordnungen', grammaticalCase: 'nominative', number: 'plural' },
    ],
    genderException: false,
    genderRule: '-ung',
    genitive: 'Ordnung',
    plural: 'Ordnungen',
    pluralIssue: null,
    pluralOnly: false,
    pluralPattern: '-(e)n',
    singularOnly: false,
  },
}

function bundleOf(words: PreparedWord[], genderRules: PreparedGenderRule[] = [ung, chen]): PreparedBundle {
  return preparedBundle({ 'gender-rules': genderRules, words })
}

/** The rows of a run's counts for the collections these tests are about. */
function formCounts(counts: unknown): unknown[] {
  return ((counts ?? []) as { collection: string }[]).filter((count) =>
    ['gender-rules', 'words'].includes(count.collection),
  )
}

function versionedFake(initial: Parameters<typeof createFakePayload>[0] = {}) {
  return createFakePayload(initial, { versioned: ['gender-rules', 'words'] })
}

function stored(fake: ReturnType<typeof createFakePayload>, collection: string, importKey: string) {
  const doc = fake.docs(collection).find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored ${collection} ${importKey}`)
  return doc
}

describe('load: gender rules', () => {
  test('creates each gender rule published, as reviewed, with its measured figures', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein]))

    expect(stored(fake, 'gender-rules', '-ung')).toMatchObject({
      _status: 'published',
      article: 'die',
      edited: false,
      ending: '-ung',
      examples: 'die Ordnung, die Ahnung',
      exceptionsExample: 'der Hornung',
      families: 1838,
      familyExceptions: 8,
      importFingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      lifecycleStatus: 'active',
      listedOnWikipedia: true,
      listWordExceptions: 0,
      listWords: 570,
      note: 'nouns from verbs: die Zeitung, die Wohnung',
      nouns: 5332,
      reliability: 0.996,
      typeReliability: 0.998,
    })
    expect(formCounts(importRun.counts)).toEqual([
      expect.objectContaining({ collection: 'gender-rules', created: 2, inBundle: 2, loaded: 2 }),
      expect.objectContaining({ collection: 'words', created: 1 }),
    ])
  })

  test('the re-import rules apply: unchanged untouched, changed updated, edited and changed a conflict, dropped archived', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([sein]))
    const chenID = stored(fake, 'gender-rules', '-chen').id
    await fake.payload.update({
      collection: 'gender-rules',
      data: { note: 'diminutives: das Häuschen' },
      id: chenID,
    })

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([sein], [{ ...chen, reliability: 0.97 }]),
    )

    expect(stored(fake, 'gender-rules', '-chen')).toMatchObject({
      note: 'diminutives: das Häuschen',
      openImportConflict: true,
      reliability: 0.971,
    })
    expect(stored(fake, 'gender-rules', '-ung')).toMatchObject({ lifecycleStatus: 'archived' })
    expect(formCounts(importRun.counts)).toEqual([
      expect.objectContaining({ archived: 1, collection: 'gender-rules', conflicts: 1 }),
      expect.objectContaining({ collection: 'words', untouched: 1 }),
    ])
    expect(importRun.conflicts).toEqual([
      expect.objectContaining({ collection: 'gender-rules', importKey: '-chen', title: '-chen' }),
    ])
  })

  test('a run without gender rules in the bundle or stored lists no count for them', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein], []))

    expect(formCounts(importRun.counts)).toEqual([expect.objectContaining({ collection: 'words' })])
  })
})

describe('load: noun forms', () => {
  test("stores a noun's forms and links it to the gender rule its ending follows", async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, bundleOf([ordnung]))

    expect(stored(fake, 'words', 'Ordnung|noun')).toMatchObject({
      noun: {
        allArticles: ['die'],
        article: 'die',
        cases: [
          { form: 'die Ordnung', grammaticalCase: 'nominative', number: 'singular' },
          { form: 'die Ordnungen', grammaticalCase: 'nominative', number: 'plural' },
        ],
        genderException: false,
        genderRule: stored(fake, 'gender-rules', '-ung').id,
        genitive: 'Ordnung',
        pluralIssue: null,
        pluralOnly: false,
        pluralPattern: '-(e)n',
        singularOnly: false,
      },
      pluralForm: 'Ordnungen',
    })
  })

  test('a noun as Postgres returns it (row ids, empty groups on other words) is untouched on a repeat import', async () => {
    const written = versionedFake()
    await loadBundle(written.payload, bundleOf([sein, ordnung]))
    const readBack = (collection: string) =>
      written.docs(collection).map((doc) => {
        const noun = doc.noun as undefined | { cases: object[] }
        return {
          ...Object.fromEntries(Object.entries(doc).reverse()),
          noun: noun
            ? { ...noun, cases: noun.cases.map((row, index) => ({ ...row, id: `row-${index}` })) }
            : {
                allArticles: [],
                article: null,
                cases: [],
                genderException: null,
                genderRule: null,
                genitive: null,
                pluralIssue: null,
                pluralOnly: null,
                pluralPattern: null,
                singularOnly: null,
              },
          pluralForm: doc.pluralForm ?? null,
        }
      })
    const fake = versionedFake({
      'gender-rules': written.docs('gender-rules'),
      words: readBack('words') as unknown as StoredDoc[],
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, ordnung]))

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(formCounts(importRun.counts)).toEqual([
      expect.objectContaining({ collection: 'gender-rules', untouched: 2 }),
      expect.objectContaining({ collection: 'words', untouched: 2 }),
    ])
  })

  test('a noun imported before its forms existed gets them as an update, not a conflict', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([ordnungIdentity]))

    const { importRun } = await loadBundle(fake.payload, bundleOf([ordnung]))

    expect(stored(fake, 'words', 'Ordnung|noun')).toMatchObject({
      edited: false,
      noun: { genitive: 'Ordnung' },
      pluralForm: 'Ordnungen',
    })
    expect(formCounts(importRun.counts)).toEqual([
      expect.objectContaining({ collection: 'gender-rules' }),
      expect.objectContaining({ collection: 'words', conflicts: 0, updated: 1 }),
    ])
  })

  test("an editor's change of a case form makes the noun edited: Wörter's next change is a conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([ordnung]))
    const word = stored(fake, 'words', 'Ordnung|noun')
    const noun = word.noun as { cases: { form: string }[] }
    await fake.payload.update({
      collection: 'words',
      data: { noun: { cases: [{ ...noun.cases[0], form: 'die Ordnung!' }, noun.cases[1]] } },
      id: word.id,
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...ordnung, rank: 213 }]))

    expect(stored(fake, 'words', 'Ordnung|noun')).toMatchObject({
      openImportConflict: true,
      rank: 212,
    })
    expect(formCounts(importRun.counts)).toEqual([
      expect.objectContaining({ collection: 'gender-rules' }),
      expect.objectContaining({ collection: 'words', conflicts: 1 }),
    ])
  })
})

const gut: PreparedWord = {
  ...sein,
  adjective: {
    comparative: 'besser',
    declension: [
      { declension: 'strong', form: 'guter', gender: 'masculine', grammaticalCase: 'nominative' },
      { declension: 'weak', form: 'der gute', gender: 'masculine', grammaticalCase: 'nominative' },
    ],
    superlative: 'am besten',
  },
  englishTerms: ['good'],
  headword: 'gut',
  importKey: 'gut|adjective',
  lemma: 'gut',
  rank: 35,
  slug: 'gut',
  wordType: 'adjective',
}

const im: PreparedWord = {
  ...sein,
  englishTerms: ['in the'],
  headword: 'im',
  importKey: 'im|preposition-contraction',
  lemma: 'im',
  preposition: { caseNote: null, contractionOf: 'in dem', governedCases: ['dative'] },
  rank: 64,
  slug: 'im',
  wordType: 'preposition-contraction',
}

describe('load: adjective and preposition forms', () => {
  test("stores an adjective's comparison and declension and a contraction's case and what it contracts", async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, bundleOf([gut, im]))

    expect(stored(fake, 'words', 'gut|adjective')).toMatchObject({
      adjective: {
        comparative: 'besser',
        declension: [
          { declension: 'strong', form: 'guter', gender: 'masculine', grammaticalCase: 'nominative' },
          { declension: 'weak', form: 'der gute', gender: 'masculine', grammaticalCase: 'nominative' },
        ],
        superlative: 'am besten',
      },
    })
    expect(stored(fake, 'words', 'im|preposition-contraction')).toMatchObject({
      preposition: { caseNote: null, contractionOf: 'in dem', governedCases: ['dative'] },
    })
  })

  test('read back as Postgres returns them (row ids, empty groups), they are untouched on a repeat import', async () => {
    const written = versionedFake()
    await loadBundle(written.payload, bundleOf([sein, gut, im]))
    const readBack = written.docs('words').map((doc) => {
      const adjective = doc.adjective as undefined | { declension: object[] }
      return {
        ...doc,
        adjective: adjective
          ? { ...adjective, declension: adjective.declension.map((row, index) => ({ ...row, id: `d-${index}` })) }
          : { comparative: null, declension: [], superlative: null },
        preposition: doc.preposition ?? { caseNote: null, contractionOf: null, governedCases: null },
      }
    })
    const fake = versionedFake({ 'gender-rules': written.docs('gender-rules'), words: readBack })

    const { importRun } = await loadBundle(fake.payload, bundleOf([sein, gut, im]))

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(importRun.counts?.find((count) => count.collection === 'words')).toMatchObject({
      untouched: 3,
    })
  })

  test("an editor's change of a declension form or of the governed case marks the word edited", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([gut, im]))
    const gutDoc = stored(fake, 'words', 'gut|adjective')
    const imDoc = stored(fake, 'words', 'im|preposition-contraction')
    await fake.payload.update({
      collection: 'words',
      data: { adjective: { superlative: 'am bästen' } },
      id: gutDoc.id,
    })
    await fake.payload.update({
      collection: 'words',
      data: { preposition: { governedCases: ['accusative'] } },
      id: imDoc.id,
    })

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...gut, rank: 36 }, { ...im, rank: 65 }]),
    )

    expect(importRun.counts?.find((count) => count.collection === 'words')).toMatchObject({
      conflicts: 2,
    })
  })
})

describe('load: forms Wörter no longer has', () => {
  test('are cleared on an unedited word, with a valid fingerprint, and a third import leaves it untouched', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([ordnung, gut, im]))
    // A newer Wörter version: Ordnung lost its gender rule and case forms,
    // gut its comparison and declension, im its preposition data.
    const ordnungWithout: PreparedWord = {
      ...ordnung,
      noun: { ...ordnung.noun!, cases: [], genderRule: null, genitive: null, plural: null },
    }
    const gutWithout: PreparedWord = { ...gut, adjective: undefined }
    const imWithout: PreparedWord = { ...im, preposition: undefined }
    const newer = bundleOf([ordnungWithout, gutWithout, imWithout])

    const second = await loadBundle(fake.payload, newer)

    expect(second.importRun.counts?.find((count) => count.collection === 'words')).toMatchObject({
      conflicts: 0,
      updated: 3,
    })
    expect(stored(fake, 'words', 'Ordnung|noun')).toMatchObject({
      noun: { cases: [], genderRule: null, genitive: null },
      pluralForm: null,
    })
    expect(stored(fake, 'words', 'gut|adjective')).toMatchObject({
      adjective: { comparative: null, declension: [], superlative: null },
    })
    expect(stored(fake, 'words', 'im|preposition-contraction')).toMatchObject({
      preposition: { caseNote: null, contractionOf: null, governedCases: [] },
    })
    for (const importKey of ['Ordnung|noun', 'gut|adjective', 'im|preposition-contraction']) {
      const doc = stored(fake, 'words', importKey)
      expect(importFingerprint(importedWords.importedValues(doc))).toBe(doc.importFingerprint)
    }

    const third = await loadBundle(fake.payload, newer)

    expect(third.importRun.counts?.find((count) => count.collection === 'words')).toMatchObject({
      conflicts: 0,
      untouched: 3,
      updated: 0,
    })
  })
})
