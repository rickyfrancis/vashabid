// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload, type StoredDoc } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { importFingerprint } from './fingerprint'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import type { PreparedVerbForms } from './verb-forms'
import { noWordMeasures } from './word-measures'
import { importedWords } from './words'

const gehenIdentity: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['go'],
  gender: null,
  headword: 'gehen',
  importKey: 'gehen|verb',
  lemma: 'gehen',
  measures: noWordMeasures,
  rank: 34,
  slug: 'gehen',
  usageLabels: [],
  wordType: 'verb',
}

const gehenForms: PreparedVerbForms = {
  ablaut: 'e – i – a',
  auxiliaries: ['sein'],
  auxiliaryNote: null,
  conjugation: [
    { form: 'gehe', person: 'first-singular', tense: 'present' },
    { form: 'ging', person: 'first-singular', tense: 'preterite' },
    { form: 'bin gegangen', person: 'first-singular', tense: 'perfect' },
    { form: 'geh! / gehe!', person: 'second-singular', tense: 'imperative' },
  ],
  irregular: true,
  meaningPatterns: [{ englishMeaning: 'to be approaching', pattern: 'with auf (+ accusative) ‘a specific time’' }],
  objectCases: [],
  partizip2: 'gegangen',
  praeteritum: 'ging',
  prepositions: [
    { grammaticalCase: 'accusative', preposition: 'in' },
    { grammaticalCase: null, preposition: 'hinter' },
  ],
  present3sg: 'geht',
  presentChange: null,
  reflexive: null,
  reflexiveShare: null,
  reflexiveUse: null,
  separable: false,
  separablePrefix: null,
  strongClass: 7,
  transitivity: 'intransitive',
  verbType: 'strong',
}

const gehen: PreparedWord = { ...gehenIdentity, verb: gehenForms }

const freuen: PreparedWord = {
  ...gehenIdentity,
  englishTerms: ['please', 'be glad'],
  headword: 'freuen',
  importKey: 'freuen|verb',
  lemma: 'freuen',
  rank: 387,
  slug: 'freuen',
  verb: {
    ...gehenForms,
    ablaut: null,
    auxiliaries: ['haben'],
    conjugation: [{ form: 'freue', person: 'first-singular', tense: 'present' }],
    irregular: false,
    meaningPatterns: [],
    objectCases: ['accusative'],
    prepositions: [{ grammaticalCase: 'accusative', preposition: 'auf' }],
    reflexive: 'accusative',
    reflexiveShare: 0.67,
    reflexiveUse: 'often',
    strongClass: null,
    transitivity: null,
    verbType: 'regular',
  },
}

const gut: PreparedWord = {
  ...gehenIdentity,
  englishTerms: ['good'],
  headword: 'gut',
  importKey: 'gut|adjective',
  lemma: 'gut',
  rank: 35,
  slug: 'gut',
  wordType: 'adjective',
}

function versionedFake(initial: Parameters<typeof createFakePayload>[0] = {}) {
  return createFakePayload(initial, { versioned: ['gender-rules', 'words'] })
}

function stored(fake: ReturnType<typeof createFakePayload>, importKey: string) {
  const doc = fake.docs('words').find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored word ${importKey}`)
  return doc
}

function wordCounts(counts: unknown) {
  return ((counts ?? []) as { collection: string }[]).find((count) => count.collection === 'words')
}

describe('load: verb forms', () => {
  test("stores a verb's principal parts, auxiliary, conjugation, valency and reflexive use", async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, preparedBundle({ words: [gehen, freuen] }))

    expect(stored(fake, 'gehen|verb')).toMatchObject({
      _status: 'published',
      edited: false,
      verb: {
        ...gehenForms,
        conjugation: gehenForms.conjugation,
        meaningPatterns: gehenForms.meaningPatterns,
        prepositions: gehenForms.prepositions,
      },
    })
    expect(stored(fake, 'freuen|verb')).toMatchObject({
      verb: { objectCases: ['accusative'], reflexive: 'accusative', reflexiveShare: 0.67, reflexiveUse: 'often' },
    })
  })

  test('read back as Postgres returns them (row ids, empty groups), they are untouched on a repeat import', async () => {
    const written = versionedFake()
    await loadBundle(written.payload, preparedBundle({ words: [gehen, freuen, gut] }))
    const withRowIDs = (rows: unknown, prefix: string) =>
      ((rows ?? []) as object[]).map((row, index) => ({ ...row, id: `${prefix}-${index}` }))
    const readBack = written.docs('words').map((doc) => {
      const verb = doc.verb as PreparedVerbForms
      return {
        ...doc,
        verb:
          doc.wordType === 'verb'
            ? {
                ...verb,
                conjugation: withRowIDs(verb.conjugation, 'c'),
                meaningPatterns: withRowIDs(verb.meaningPatterns, 'm'),
                prepositions: withRowIDs(verb.prepositions, 'p'),
              }
            : {
                ablaut: null,
                auxiliaries: null,
                auxiliaryNote: null,
                conjugation: [],
                irregular: null,
                meaningPatterns: [],
                objectCases: null,
                partizip2: null,
                praeteritum: null,
                prepositions: [],
                present3sg: null,
                presentChange: null,
                reflexive: null,
                reflexiveShare: null,
                reflexiveUse: null,
                separable: null,
                separablePrefix: null,
                strongClass: null,
                transitivity: null,
                verbType: null,
              },
      }
    })
    const fake = versionedFake({ words: readBack as unknown as StoredDoc[] })

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [gehen, freuen, gut] }))

    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(wordCounts(importRun.counts)).toMatchObject({ untouched: 3 })
  })

  test('a verb imported before its forms existed gets them as an update, not a conflict', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [gehenIdentity] }))

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [gehen] }))

    expect(stored(fake, 'gehen|verb')).toMatchObject({
      edited: false,
      verb: { auxiliaries: ['sein'], partizip2: 'gegangen' },
    })
    expect(wordCounts(importRun.counts)).toMatchObject({ conflicts: 0, updated: 1 })
  })

  test("an editor's change of a conjugation cell makes the verb edited: Wörter's next change is a conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [gehen] }))
    const word = stored(fake, 'gehen|verb')
    const verb = word.verb as PreparedVerbForms
    await fake.payload.update({
      collection: 'words',
      data: { verb: { conjugation: [{ ...verb.conjugation[0], form: 'geh' }, ...verb.conjugation.slice(1)] } },
      id: word.id,
    })

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [{ ...gehen, rank: 33 }] }))

    expect(stored(fake, 'gehen|verb')).toMatchObject({ openImportConflict: true, rank: 34 })
    expect(wordCounts(importRun.counts)).toMatchObject({ conflicts: 1 })
  })

  test("an editor's change of the auxiliary or the reflexive use makes the verb edited", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [gehen, freuen] }))
    await fake.payload.update({
      collection: 'words',
      data: { verb: { auxiliaries: ['haben'] } },
      id: stored(fake, 'gehen|verb').id,
    })
    await fake.payload.update({
      collection: 'words',
      data: { verb: { reflexiveUse: 'only' } },
      id: stored(fake, 'freuen|verb').id,
    })

    const { importRun } = await loadBundle(
      fake.payload,
      preparedBundle({ words: [{ ...gehen, rank: 33 }, { ...freuen, rank: 388 }] }),
    )

    expect(wordCounts(importRun.counts)).toMatchObject({ conflicts: 2 })
  })

  test('verb forms Wörter no longer has are cleared on an unedited verb, and a third import leaves it untouched', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, preparedBundle({ words: [gehen] }))
    const newer = preparedBundle({ words: [gehenIdentity] })

    const second = await loadBundle(fake.payload, newer)

    expect(wordCounts(second.importRun.counts)).toMatchObject({ conflicts: 0, updated: 1 })
    const doc = stored(fake, 'gehen|verb')
    expect(doc).toMatchObject({
      verb: {
        ablaut: null,
        auxiliaries: [],
        conjugation: [],
        irregular: false,
        meaningPatterns: [],
        partizip2: null,
        prepositions: [],
        reflexiveShare: null,
        strongClass: null,
        verbType: null,
      },
    })
    expect(importFingerprint(importedWords.importedValues(doc))).toBe(doc.importFingerprint)

    const third = await loadBundle(fake.payload, newer)

    expect(wordCounts(third.importRun.counts)).toMatchObject({ conflicts: 0, untouched: 1, updated: 0 })
  })
})
