// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import { importFingerprint } from './fingerprint'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures, wordMeasuresValues } from './word-measures'
import type { PreparedWordRelations } from './word-relations'

const now = () => new Date('2026-12-10T10:00:00.000Z')

const relations: Required<Omit<PreparedWordRelations, 'topics'>> = {
  collocations: [
    {
      example: {
        englishTranslation: 'She is not afraid of anything.',
        germanSentence: 'Sie hat vor nichts Angst.',
        kind: 'learner-sentence',
        link: null,
        words: ['haben|verb', 'vor|preposition'],
      },
      fixed: 'fixed-prepositions',
      fixedCase: 'dative',
      grammaticalCase: 'dative',
      measures: { caseShare: 1, count: 842, leipzigScore: 2611.3, score: 6021.2 },
      partner: 'vor',
      partnerWord: 'vor|preposition',
      partnerWordType: 'preposition',
      pattern: 'noun-preposition',
      phrase: null,
      preposition: null,
      weak: false,
    },
    {
      example: {
        englishTranslation: null,
        germanSentence: 'Die Angst wächst.',
        kind: 'news-sentence',
        link: 'https://example.org/artikel',
        words: ['wachsen|verb'],
      },
      fixed: null,
      fixedCase: null,
      grammaticalCase: null,
      measures: { caseShare: null, count: 3, leipzigScore: null, score: 12.5 },
      partner: 'wachsen',
      partnerWord: null,
      partnerWordType: 'verb',
      pattern: 'verb-adverb',
      phrase: null,
      preposition: null,
      weak: true,
    },
  ],
  compounds: [{ compoundWord: 'Angsthase|noun', lemma: 'Angsthase', linking: null, position: 'first', wordType: 'noun' }],
  fixedPrepositions: [
    {
      confidence: 'dictionary',
      display: 'die Angst vor + Dat',
      english: 'fear of',
      example: {
        englishTranslation: 'She is not afraid of anything.',
        germanSentence: 'Sie hat vor nichts Angst.',
        kind: 'learner-sentence',
        link: null,
        words: ['haben|verb', 'vor|preposition'],
      },
      grammaticalCase: 'dative',
      measures: { caseShare: null, count: 842, lift: 209, objectCount: 378, share: 0.482 },
      note: null,
      preposition: 'vor',
    },
    {
      confidence: 'co-occurrence',
      display: 'die Angst um + Akk',
      english: null,
      example: null,
      grammaticalCase: 'accusative',
      measures: { caseShare: null, count: 1, lift: null, objectCount: 0, share: null },
      note: 'seen 1x in Tatoeba',
      preposition: 'um',
    },
  ],
  wordFamily: [
    { distance: 1, lemma: 'ängstlich', memberWord: 'ängstlich|adjective', relation: 'derived', via: null, wordType: 'adjective' },
    { distance: 2, lemma: 'verängstigen', memberWord: null, relation: 'derived-of-derived', via: 'ängstigen', wordType: 'verb' },
  ],
  wordParts: [],
}

const angst: PreparedWord = {
  batch: 3,
  cefrEstimated: false,
  cefrLevel: 'A2',
  englishTerms: ['fear'],
  gender: 'die',
  headword: 'die Angst',
  importKey: 'Angst|noun',
  lemma: 'Angst',
  measures: noWordMeasures,
  rank: 232,
  slug: 'die-angst',
  usageLabels: [],
  wordType: 'noun',
  ...relations,
}

const angsthase: PreparedWord = {
  ...angst,
  collocations: undefined,
  compounds: undefined,
  fixedPrepositions: undefined,
  headword: 'der Angsthase',
  importKey: 'Angsthase|noun',
  lemma: 'Angsthase',
  rank: 7379,
  slug: 'der-angsthase',
  wordFamily: undefined,
  wordParts: [
    { form: 'Angst', kind: 'compound', lemma: 'Angst', partWord: 'Angst|noun', role: 'part', wordType: 'noun' },
    { form: 'hase', kind: 'compound', lemma: 'Hase', partWord: 'Hase|noun', role: 'part', wordType: 'noun' },
  ],
}

type Row = Record<string, unknown>

function stored(fake: ReturnType<typeof createFakePayload>, importKey: string): Row {
  const word = fake.docs('words').find((doc) => doc.importKey === importKey)
  if (!word) throw new Error(`No stored ${importKey}`)
  return word
}

/** What Postgres returns: a row id on every array row, other key order, empty groups as nulls. */
function asPostgresReturns(rows: unknown, prefix: string): Row[] {
  return ((rows as Row[] | undefined) ?? []).map((row, index) => {
    const result: Row = { id: `${prefix}-${index}` }
    for (const [key, value] of Object.entries(row).reverse()) {
      result[key] =
        key === 'example' && value === null
          ? { englishTranslation: null, germanSentence: null, kind: null, link: null, words: null }
          : value
    }
    return result
  })
}

function wordCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'words')
}

describe('load: word relations', () => {
  test("writes a word's collocations, fixed prepositions, family, compounds and parts, links by import key", async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })

    await loadBundle(fake.payload, preparedBundle({ words: [angst, angsthase] }), { now })

    expect(stored(fake, 'Angst|noun')).toMatchObject({
      collocations: [
        {
          example: {
            englishTranslation: 'She is not afraid of anything.',
            germanSentence: 'Sie hat vor nichts Angst.',
            kind: 'learner-sentence',
            link: null,
          },
          fixed: 'fixed-prepositions',
          fixedCase: 'dative',
          grammaticalCase: 'dative',
          measures: { caseShare: 1, count: 842, leipzigScore: 2611.3, score: 6021.2 },
          partner: 'vor',
          partnerWord: 'vor|preposition',
          partnerWordType: 'preposition',
          pattern: 'noun-preposition',
          phrase: null,
          preposition: null,
          weak: false,
        },
        { partner: 'wachsen', partnerWord: null, weak: true },
      ],
      compounds: [{ compoundWord: 'Angsthase|noun', lemma: 'Angsthase', linking: null, position: 'first', wordType: 'noun' }],
      fixedPrepositions: [
        {
          confidence: 'dictionary',
          display: 'die Angst vor + Dat',
          english: 'fear of',
          example: { englishTranslation: 'She is not afraid of anything.', germanSentence: 'Sie hat vor nichts Angst.' },
          grammaticalCase: 'dative',
          measures: { count: 842, lift: 209, objectCount: 378, share: 0.482 },
          preposition: 'vor',
        },
        { display: 'die Angst um + Akk', note: 'seen 1x in Tatoeba' },
      ],
      wordFamily: [
        { distance: 1, lemma: 'ängstlich', memberWord: 'ängstlich|adjective', relation: 'derived', via: null, wordType: 'adjective' },
        { distance: 2, lemma: 'verängstigen', memberWord: null, relation: 'derived-of-derived', via: 'ängstigen' },
      ],
    })
    // Payload's Postgres adapter cannot write a group that is null: an absent example is an empty group.
    expect((stored(fake, 'Angst|noun').fixedPrepositions as Row[])[1].example).toEqual({
      englishTranslation: null,
      germanSentence: null,
      kind: null,
      link: null,
      words: null,
    })
    expect(stored(fake, 'Angsthase|noun').wordParts).toEqual([
      { form: 'Angst', kind: 'compound', lemma: 'Angst', partWord: 'Angst|noun', role: 'part', wordType: 'noun' },
      { form: 'hase', kind: 'compound', lemma: 'Hase', partWord: 'Hase|noun', role: 'part', wordType: 'noun' },
    ])
  })

  test('a word read back as Postgres returns it is untouched by the same bundle', async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    const bundle = preparedBundle({ words: [angst] })
    await loadBundle(fake.payload, bundle, { now })
    const word = stored(fake, 'Angst|noun')
    await fake.payload.update({
      collection: 'words',
      data: {
        ...Object.fromEntries(
          ['collocations', 'fixedPrepositions', 'wordFamily', 'compounds'].map((field) => [
            field,
            asPostgresReturns(word[field], field),
          ]),
        ),
        topicTags: [],
        wordParts: [],
      },
      id: word.id as number,
    })
    expect((stored(fake, 'Angst|noun').fixedPrepositions as Row[])[1].example).toEqual({
      englishTranslation: null,
      germanSentence: null,
      kind: null,
      link: null,
      words: null,
    })

    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 0, untouched: 1, updated: 0 })
  })

  test("an editor's change to a collocation makes the word edited: Wörter's next change is an import conflict", async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    await loadBundle(fake.payload, preparedBundle({ words: [angst] }), { now })
    const word = stored(fake, 'Angst|noun')
    await fake.payload.update({
      collection: 'words',
      data: {
        collocations: (word.collocations as Row[]).map((row, index) =>
          index === 0 ? { ...row, example: { ...(row.example as Row), englishTranslation: 'She fears nothing.' } } : row,
        ),
      },
      id: word.id as number,
    })

    const changed: PreparedWord = { ...angst, compounds: [] }
    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [changed] }), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'Angst|noun').compounds).toHaveLength(1)
  })

  test('a word imported before its relations gets them as an update, not a conflict', async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    const withoutRelations: PreparedWord = {
      ...angst,
      collocations: undefined,
      compounds: undefined,
      fixedPrepositions: undefined,
      wordFamily: undefined,
      wordParts: undefined,
    }
    await loadBundle(fake.payload, preparedBundle({ words: [withoutRelations] }), { now })
    const word = stored(fake, 'Angst|noun')
    // The fingerprint as an import before #25 stored it: the same values, no relation fields.
    expect(word.importFingerprintFields).not.toContain('collocations')
    expect(word.importFingerprint).toBe(
      importFingerprint({
        batch: 3,
        cefrEstimated: false,
        cefrLevel: 'A2',
        englishTerms: ['fear'],
        gender: 'die',
        headword: 'die Angst',
        lemma: 'Angst',
        measures: wordMeasuresValues(noWordMeasures),
        rank: 232,
        usageLabels: [],
        wordType: 'noun',
      }),
    )

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [angst] }), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(stored(fake, 'Angst|noun').collocations).toHaveLength(2)
  })

  test("stores a relation example's list words, and a Wörter change to them updates an unedited word", async () => {
    const fake = createFakePayload({}, { versioned: ['words'] })
    await loadBundle(fake.payload, preparedBundle({ words: [angst] }), { now })

    const collocations = stored(fake, 'Angst|noun').collocations as Row[]
    expect((collocations[0].example as Row).words).toEqual(['haben|verb', 'vor|preposition'])
    expect(((stored(fake, 'Angst|noun').fixedPrepositions as Row[])[0].example as Row).words).toEqual([
      'haben|verb',
      'vor|preposition',
    ])

    const relinked: PreparedWord = {
      ...angst,
      collocations: angst.collocations?.map((row, index) =>
        index === 0 ? { ...row, example: { ...row.example, words: ['haben|verb', 'vor|preposition', 'nichts|pronoun'] } } : row,
      ),
    }
    const { importRun } = await loadBundle(fake.payload, preparedBundle({ words: [relinked] }), { now })

    expect(wordCounts(importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(((stored(fake, 'Angst|noun').collocations as Row[])[0].example as Row).words).toEqual([
      'haben|verb',
      'vor|preposition',
      'nichts|pronoun',
    ])
  })
})
