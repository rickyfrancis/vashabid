// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle, type PrepareOptions } from './prepare'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'
import {
  insertPhraseRows,
  type WorterPhraseRow,
  type WorterPhraseWordRow,
} from './test-support/worter-phrases'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const words: WorterWordRow[] = [
  { batch: 1, cefr: 'A1', display: 'es', id: 6, lemma: 'es', pos: 'pronoun', rank: 6 },
  { batch: 1, cefr: 'A1', display: 'mir', id: 40, lemma: 'mir', pos: 'pronoun', rank: 40 },
  { batch: 1, cefr: 'A1', display: 'geben', id: 50, lemma: 'geben', pos: 'verb', rank: 50 },
  {
    batch: 2,
    cefr: 'A1',
    display: 'leid',
    id: 145,
    lemma: 'leid',
    main_phrase: ' es tut mir leid ',
    main_phrase_en: "I'm sorry",
    pos: 'adjective',
    rank: 145,
  },
  {
    article: 'die',
    batch: 3,
    cefr: 'A1',
    display: 'die Ordnung',
    gender: 'f',
    id: 212,
    lemma: 'Ordnung',
    main_phrase: 'in Ordnung',
    main_phrase_en: null,
    pos: 'noun',
    rank: 212,
  },
  { batch: 61, cefr: 'A2', display: 'leidtun', id: 6012, lemma: 'leidtun', pos: 'verb', rank: 6012 },
]

/** Phrases as Wörter stores them, out of order. */
const phrases: WorterPhraseRow[] = [
  {
    english: '["I\'m sorry", " I am sorry "]',
    example_de: 'Es tut mir leid, dass ich zu spät bin.',
    example_en: "I'm sorry I'm late.",
    example_id: 1234,
    example_source: 'tatoeba',
    id: 34,
    leipzig_freq: 812,
    leipzig_unit: 'tut mir leid',
    match: 'sequence',
    note_de: 'Entschuldigung',
    phrase: 'es tut mir leid',
    sort: 33,
    sources: '["wiktionary-de", "wiktionary-en"]',
    tatoeba_count: 1500,
    type: 'fixed_phrase',
    types: '["fixed_phrase", "expression"]',
    usage: '[]',
    variants: '["tut mir leid"]',
  },
  {
    english: '["there is, there are"]',
    example_de: 'Gibt es uns?',
    example_en: 'Do we exist?',
    example_id: 813642,
    example_source: 'tatoeba',
    id: 1,
    match: 'sequence',
    phrase: 'es gibt',
    sort: 0,
    tatoeba_count: 8146,
    type: 'idiom',
  },
  {
    id: 900,
    phrase: 'Mir nichts, dir nichts',
    sort: 899,
    type: 'saying',
    usage: '["outdated", "regional"]',
  },
]

const phraseWords: WorterPhraseWordRow[] = [
  { phrase_id: 34, word_id: 6012 },
  { phrase_id: 34, word_id: 6 },
  { headword: 1, phrase_id: 34, word_id: 145 },
  { phrase_id: 34, word_id: 40 },
  { phrase_id: 1, word_id: 6 },
  { headword: 1, phrase_id: 1, word_id: 50 },
  { phrase_id: 900, word_id: 40 },
]

function prepare(
  rows: { phraseWords?: readonly WorterPhraseWordRow[]; phrases?: readonly WorterPhraseRow[] } = {
    phraseWords,
    phrases,
  },
  options: Partial<PrepareOptions> = {},
) {
  const databasePath = createWorterDatabase(words)
  insertPhraseRows(databasePath, rows)
  return prepareBundle({ databasePath, source, ...options })
}

describe('prepare: phrases', () => {
  test("every phrase in Wörter's order (most frequent first), with the fields the import keeps", () => {
    const bundle = prepare()
    const prepared = bundle.collections.phrases

    expect(prepared.map((phrase) => phrase.importKey)).toEqual([
      'es gibt',
      'es tut mir leid',
      'Mir nichts, dir nichts',
    ])
    expect(prepared[1]).toEqual({
      englishTerms: ["I'm sorry", 'I am sorry'],
      example: {
        englishTranslation: "I'm sorry I'm late.",
        germanSentence: 'Es tut mir leid, dass ich zu spät bin.',
        kind: 'learner-sentence',
        sourceId: 1234,
      },
      germanNote: 'Entschuldigung',
      importKey: 'es tut mir leid',
      measures: {
        leipzigFrequency: 812,
        leipzigUnit: 'tut mir leid',
        match: 'sequence',
        sort: 33,
        tatoebaCount: 1500,
      },
      phrase: 'es tut mir leid',
      slug: 'es-tut-mir-leid',
      type: 'fixed-phrase',
      types: ['fixed-phrase', 'expression'],
      usageLabels: [],
      variants: ['tut mir leid'],
      // In the words' rank order, the word Wörter files the phrase under marked.
      words: [
        { headword: false, word: 'es|pronoun' },
        { headword: false, word: 'mir|pronoun' },
        { headword: true, word: 'leid|adjective' },
        { headword: false, word: 'leidtun|verb' },
      ],
    })
    expect(bundle.manifest.counts.phrases).toBe(3)
  })
})

describe('prepare: what a phrase keeps and what stops prepare', () => {
  test("Wörter's id and sources are not kept; no example sentence is no example; usage labels in Vashabid's values", () => {
    const saying = prepare().collections.phrases[2]

    expect(saying).toMatchObject({
      example: null,
      germanNote: null,
      type: 'saying',
      types: ['saying'],
      usageLabels: ['outdated', 'regional'],
      words: [{ headword: false, word: 'mir|pronoun' }],
    })
    expect(Object.keys(saying)).not.toContain('sources')
    expect(Object.keys(saying)).not.toContain('id')
  })

  test("an example from Wörter's dictionaries is a dictionary example", () => {
    const [phrase] = prepare({
      phrases: [
        { example_de: 'Er leistete Erste Hilfe.', example_source: 'wiktionary-de', id: 1, phrase: 'Erste Hilfe', sort: 0 },
      ],
    }).collections.phrases

    expect(phrase.example).toEqual({
      englishTranslation: null,
      germanSentence: 'Er leistete Erste Hilfe.',
      kind: 'dictionary-example',
      sourceId: null,
    })
  })

  test('the same phrase twice stops prepare', () => {
    expect(() =>
      prepare({ phrases: [{ id: 1, phrase: 'es gibt', sort: 0 }, { id: 2, phrase: ' es gibt', sort: 1 }] }),
    ).toThrow(/Wörter has the phrase "es gibt" twice/)
  })

  test.each<[string, WorterPhraseRow, RegExp]>([
    ['type', { id: 1, phrase: 'es gibt', sort: 0, type: 'slogan' }, /Unknown Wörter phrase type "slogan" for the phrase "es gibt"/],
    ['further type', { id: 1, phrase: 'es gibt', sort: 0, type: 'idiom', types: '["idiom", "motto"]' }, /Unknown Wörter phrase type "motto"/],
    ['match', { id: 1, match: 'fuzzy', phrase: 'es gibt', sort: 0 }, /Unknown Wörter phrase match "fuzzy"/],
    ['usage label', { id: 1, phrase: 'es gibt', sort: 0, usage: '["poetic"]' }, /Unknown Wörter usage label "poetic" for the phrase "es gibt"/],
  ])('an unknown %s stops prepare', (_what, row, error) => {
    expect(() => prepare({ phrases: [row] })).toThrow(error)
  })

  test('slugs spell out German letters and drop other accents; the more frequent of two phrases keeps the plain slug', () => {
    const bundle = prepare({
      phrases: [
        { id: 3, phrase: 'recht haben', sort: 5 },
        { id: 1, phrase: 'Recht haben', sort: 1 },
        { id: 2, phrase: 'Crème fraîche', sort: 2 },
        { id: 4, phrase: 'um … herum', sort: 3 },
        { id: 5, phrase: 'Grüß Gott', sort: 4 },
      ],
    })

    expect(bundle.collections.phrases.map((phrase) => phrase.slug)).toEqual([
      'recht-haben',
      'creme-fraiche',
      'um-herum',
      'gruess-gott',
      'recht-haben-2',
    ])
  })
})

describe('prepare: phrases of a subset (the seed fixture)', { timeout: 20_000 }, () => {
  test('a subset keeps the phrases whose words it all holds, and the extra phrases it names', () => {
    const subset = prepare(undefined, { batches: [1] })
    expect(subset.collections.phrases.map((phrase) => phrase.importKey)).toEqual(['es gibt', 'Mir nichts, dir nichts'])

    const withExtras = prepare(undefined, {
      batches: [1],
      extraImportKeys: ['leid|adjective'],
      extraPhrases: ['es tut mir leid'],
    })
    expect(withExtras.collections.phrases.map((phrase) => phrase.importKey)).toEqual([
      'es gibt',
      'es tut mir leid',
      'Mir nichts, dir nichts',
    ])
    // Its words as Wörter has them: load links those the subset holds.
    expect(withExtras.collections.phrases[1].words).toHaveLength(4)
    expect(withExtras.manifest.counts.phrases).toBe(3)
  })

  test('an extra phrase Wörter does not have stops prepare', () => {
    expect(() => prepare(undefined, { batches: [1], extraPhrases: ['es tut mir nicht leid'] })).toThrow(
      /Extra phrase "es tut mir nicht leid" is not in the Wörter database/,
    )
  })
})

describe("prepare: a word's main phrase", () => {
  test("a word learnt in one phrase carries Wörter's main phrase and its English; other words none", () => {
    const prepared = prepare().collections.words
    const byKey = (importKey: string) => prepared.find((word) => word.importKey === importKey)

    expect(byKey('leid|adjective')?.mainPhrase).toEqual({ english: "I'm sorry", phrase: 'es tut mir leid' })
    expect(byKey('Ordnung|noun')?.mainPhrase).toEqual({ english: null, phrase: 'in Ordnung' })
    expect(byKey('mir|pronoun')?.mainPhrase).toBeNull()
  })
})
