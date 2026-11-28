// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

/** A word without Wörter senses or synonyms (the meanings have their own tests). */
const noMeanings = { meanings: [], synonyms: [], topSynonyms: [] }

const der: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'der / die / das',
  english: '["the", "that", "who"]',
  lemma: 'der',
  pos: 'article/determiner',
  rank: 1,
  usage: null,
}
const sein: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'sein',
  english: '["be", "exist"]',
  lemma: 'sein',
  pos: 'verb',
  rank: 2,
}
const mann: WorterWordRow = {
  article: 'der',
  batch: 1,
  cefr: 'A1',
  display: 'der Mann',
  english: '["man", "husband"]',
  gender: 'm',
  lemma: 'Mann',
  pos: 'noun',
  rank: 81,
}

describe('prepare: word identity', () => {
  test('turns each Wörter word into a word document keyed by lemma and part of speech', () => {
    const databasePath = createWorterDatabase([der, sein, mann])

    const bundle = prepareBundle({ databasePath, source })

    expect(bundle.collections.words).toMatchObject([
      {
        batch: 1,
        cefrEstimated: false,
        cefrLevel: 'A1',
        englishTerms: ['the', 'that', 'who'],
        gender: null,
        headword: 'der / die / das',
        importKey: 'der|article-determiner',
        lemma: 'der',
        ...noMeanings,
        rank: 1,
        slug: 'der-die-das',
        usageLabels: [],
        wordType: 'article-determiner',
      },
      {
        batch: 1,
        cefrEstimated: false,
        cefrLevel: 'A1',
        englishTerms: ['be', 'exist'],
        gender: null,
        headword: 'sein',
        importKey: 'sein|verb',
        lemma: 'sein',
        ...noMeanings,
        rank: 2,
        slug: 'sein',
        usageLabels: [],
        wordType: 'verb',
      },
      {
        batch: 1,
        cefrEstimated: false,
        cefrLevel: 'A1',
        englishTerms: ['man', 'husband'],
        gender: 'der',
        headword: 'der Mann',
        importKey: 'Mann|noun',
        lemma: 'Mann',
        ...noMeanings,
        // Its forms: prepare-forms.test.ts.
        noun: expect.objectContaining({ article: 'der' }),
        rank: 81,
        slug: 'der-mann',
        usageLabels: [],
        wordType: 'noun',
      },
    ])
  })
})

describe('prepare: CEFR level', () => {
  test('flags a level Wörter estimated from rank as an estimated CEFR level', () => {
    const euch: WorterWordRow = {
      batch: 2,
      cefr: 'A1',
      cefr_source: 'estimated_from_rank',
      display: 'euch',
      english: '["you"]',
      lemma: 'euch',
      pos: 'pronoun',
      rank: 101,
    }
    const databasePath = createWorterDatabase([sein, euch])

    const words = prepareBundle({ databasePath, source }).collections.words

    expect(words.map((word) => [word.lemma, word.cefrLevel, word.cefrEstimated])).toEqual([
      ['sein', 'A1', false],
      ['euch', 'A1', true],
    ])
  })
})

describe('prepare: usage labels', () => {
  test("maps the word's Wörter usage labels to Vashabid's kebab-case values", () => {
    const servus: WorterWordRow = {
      batch: 40,
      cefr: 'B2',
      display: 'servus',
      english: '["hi", "bye"]',
      lemma: 'servus',
      pos: 'interjection',
      rank: 3999,
      usage: '["colloquial", "Austrian"]',
    }
    const databasePath = createWorterDatabase([servus])

    const [word] = prepareBundle({ databasePath, source }).collections.words

    expect(word.usageLabels).toEqual(['colloquial', 'austrian'])
  })

  test('stops on a usage label Vashabid does not know', () => {
    const databasePath = createWorterDatabase([
      { ...sein, usage: '["poetic-ish"]' },
    ])

    expect(() => prepareBundle({ databasePath, source })).toThrow(
      /usage label "poetic-ish"/,
    )
  })
})

describe('prepare: slugs', () => {
  test('the more frequent of two words with one headword keeps the plain slug, the other gets its part of speech', () => {
    const seinPossessive: WorterWordRow = {
      batch: 1,
      cefr: 'A1',
      display: 'sein',
      english: '["his", "its"]',
      lemma: 'sein',
      pos: 'article/determiner',
      rank: 25,
    }
    const databasePath = createWorterDatabase([seinPossessive, sein])

    const words = prepareBundle({ databasePath, source }).collections.words

    expect(words.map((word) => [word.importKey, word.slug])).toEqual([
      ['sein|verb', 'sein'],
      ['sein|article-determiner', 'sein-article-determiner'],
    ])
  })

  test('spells out German letters in slugs', () => {
    const databasePath = createWorterDatabase([
      { ...mann, display: 'das Mädchen', lemma: 'Mädchen', gender: 'n', article: 'das' },
      { ...sein, display: 'groß', lemma: 'groß', pos: 'adjective', rank: 3 },
    ])

    const words = prepareBundle({ databasePath, source }).collections.words

    expect(words.map((word) => word.slug)).toEqual(['gross', 'das-maedchen'])
  })
})

describe('prepare: the Wörter database', () => {
  test('is opened read-only and is byte-identical afterwards', () => {
    const databasePath = createWorterDatabase([der, sein, mann])
    const before = createHash('sha256').update(readFileSync(databasePath)).digest('hex')

    prepareBundle({ databasePath, source })

    const after = createHash('sha256').update(readFileSync(databasePath)).digest('hex')
    expect(after).toBe(before)
  })

  test('stamps the bundle with the Wörter version, the source hash and the row counts', () => {
    const databasePath = createWorterDatabase([der, sein, mann])

    expect(prepareBundle({ databasePath, source }).manifest).toMatchObject({
      counts: { words: 3 },
      sourceSha256: 'a'.repeat(64),
      subset: false,
      worterVersion: 'db-test',
    })
  })

  test('copies no sources, overrides, provenance or review notes', () => {
    const databasePath = createWorterDatabase([
      { ...sein, ipa: 'zaɪ̯n', ipa_source: 'wiktionary', review_note: 'checked', verified: 'yes' },
    ])

    const bundle = prepareBundle({ databasePath, source })
    const serialized = JSON.stringify(bundle)

    expect(Object.keys(bundle.collections)).not.toContain('sources')
    expect(Object.keys(bundle.collections)).not.toContain('overrides')
    for (const leftOut of ['wiktionary', 'CC BY-SA', 'checked', 'verbformen', 'cefr_source', 'ipa_source']) {
      expect(serialized).not.toContain(leftOut)
    }
  })
})

describe('prepare: a subset for the seed fixture', () => {
  test('keeps only the chosen batches, with the slugs the full import gives them', () => {
    const seinPossessive: WorterWordRow = {
      batch: 2,
      cefr: 'A1',
      display: 'sein',
      english: '["his"]',
      lemma: 'sein',
      pos: 'article/determiner',
      rank: 150,
    }
    const seinVerb: WorterWordRow = { ...sein, batch: 3, rank: 250 }
    const databasePath = createWorterDatabase([der, seinPossessive, seinVerb])

    const bundle = prepareBundle({ batches: [2], databasePath, source })

    expect(bundle.collections.words.map((word) => [word.importKey, word.slug])).toEqual([
      ['sein|article-determiner', 'sein'],
    ])
    expect(bundle.manifest.counts.words).toBe(1)
  })

  test('marks the bundle a subset of Wörter, so its load archives nothing', () => {
    const databasePath = createWorterDatabase([der, sein, mann])

    expect(prepareBundle({ batches: [1], databasePath, source }).manifest.subset).toBe(true)
  })

  test('refuses a narrowing option that is given but empty: it would select nothing', () => {
    const databasePath = createWorterDatabase([der, sein, mann])

    for (const narrowing of [
      { batches: [] },
      { extraImportKeys: [] },
      { grammarSubset: { cefrLevels: [], extraTopics: [] } },
    ]) {
      expect(() => prepareBundle({ ...narrowing, databasePath, source })).toThrow(
        /is empty: it would select nothing/,
      )
    }
  })

  test('any option that narrows Wörter marks the bundle a subset, each on its own', () => {
    const databasePath = createWorterDatabase([der, sein, mann])

    expect(prepareBundle({ databasePath, extraImportKeys: ['sein|verb'], source }).manifest.subset).toBe(true)
    expect(
      prepareBundle({ databasePath, grammarSubset: { cefrLevels: ['A1'], extraTopics: [] }, source }).manifest.subset,
    ).toBe(true)
    expect(prepareBundle({ databasePath, source }).manifest.subset).toBe(false)
  })
})

describe('prepare: extra words for the seed fixture', () => {
  test('adds the named words to the chosen batches, in rank order', () => {
    const okay: WorterWordRow = {
      article: 'das',
      batch: 6,
      cefr: 'A1',
      display: 'das Okay',
      english: null,
      gender: 'n',
      lemma: 'Okay',
      pos: 'noun',
      rank: 529,
    }
    const databasePath = createWorterDatabase([der, sein, okay, { ...mann, batch: 7, rank: 650 }])

    const bundle = prepareBundle({
      batches: [1],
      databasePath,
      extraImportKeys: ['Okay|noun'],
      source,
    })

    expect(bundle.collections.words.map((word) => [word.importKey, word.englishTerms])).toEqual([
      ['der|article-determiner', ['the', 'that', 'who']],
      ['sein|verb', ['be', 'exist']],
      ['Okay|noun', []],
    ])
    expect(bundle.manifest.counts.words).toBe(3)
  })

  test('stops when a named extra word is not in the Wörter database', () => {
    const databasePath = createWorterDatabase([der])

    expect(() =>
      prepareBundle({ batches: [1], databasePath, extraImportKeys: ['Okay|noun'], source }),
    ).toThrow(/Okay\|noun/)
  })
})
