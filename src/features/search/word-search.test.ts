import type { TopicTag, Word } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { WordService } from '@/features/words/service'
import { SearchRepository } from './repository'
import { SearchService } from './service'
import { createInMemoryFind } from './test-support/in-memory-find'
import { withSearchIndex } from './word-search-index'

type Conjugation = NonNullable<NonNullable<Word['verb']>['conjugation']>

let nextID = 1

/** A published, active word as the save hook stores it: with its search index. */
function saved(overrides: Partial<Word> & Pick<Word, 'headword' | 'lemma' | 'slug' | 'wordType'>): Word {
  return withSearchIndex({
    _status: 'published',
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [] },
    id: nextID++,
    lifecycleStatus: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as Word)
}

const cells = (tense: Conjugation[number]['tense'], forms: string[]): Conjugation =>
  forms.map((form, index) => ({
    form,
    person: (['first-singular', 'second-singular', 'third-singular', 'first-plural', 'second-plural', 'third-plural'] as const)[index],
    tense,
  }))

const gehen = saved({
  english: { meanings: [{ meaning: 'to go' }, { meaning: 'to walk' }] },
  headword: 'gehen',
  lemma: 'gehen',
  rank: 34,
  slug: 'gehen',
  verb: {
    conjugation: [
      ...cells('present', ['gehe', 'gehst', 'geht', 'gehen', 'geht', 'gehen']),
      ...cells('preterite', ['ging', 'gingst', 'ging', 'gingen', 'gingt', 'gingen']),
      ...cells('perfect', ['bin gegangen', 'bist gegangen', 'ist gegangen', 'sind gegangen', 'seid gegangen', 'sind gegangen']),
      { form: 'geh! / gehe!', person: 'second-singular', tense: 'imperative' },
    ],
    partizip2: 'gegangen',
    present3sg: 'geht',
    praeteritum: 'ging',
  },
  wordType: 'verb',
})

const frau = saved({
  english: { meanings: [{ meaning: 'woman' }, { meaning: 'wife' }] },
  gender: 'die',
  headword: 'die Frau',
  lemma: 'Frau',
  noun: {
    article: 'die',
    cases: [
      { form: 'die Frau', grammaticalCase: 'nominative', number: 'singular' },
      { form: 'die Frauen', grammaticalCase: 'nominative', number: 'plural' },
      { form: 'den Frauen', grammaticalCase: 'dative', number: 'plural' },
    ],
  },
  pluralForm: 'Frauen',
  rank: 112,
  slug: 'die-frau',
  wordType: 'noun',
})

const mann = saved({
  english: { meanings: [{ meaning: 'man' }, { meaning: 'husband' }] },
  gender: 'der',
  headword: 'der Mann',
  lemma: 'Mann',
  noun: {
    article: 'der',
    cases: [
      { form: 'die Männer / die Mannen', grammaticalCase: 'nominative', number: 'plural' },
      { form: '(des) Mannes / (des) Manns', grammaticalCase: 'genitive', number: 'singular' },
    ],
  },
  rank: 50,
  slug: 'der-mann',
  wordType: 'noun',
})

const gut = saved({
  adjective: {
    comparative: 'besser',
    declension: [
      { declension: 'strong', form: 'guter', gender: 'masculine', grammaticalCase: 'nominative' },
      { declension: 'weak', form: 'der gute', gender: 'masculine', grammaticalCase: 'nominative' },
      { declension: 'mixed', form: 'keinem guten', gender: 'masculine', grammaticalCase: 'dative' },
    ],
    superlative: 'am besten',
  },
  english: { meanings: [{ meaning: 'good' }] },
  headword: 'gut',
  lemma: 'gut',
  rank: 35,
  slug: 'gut',
  wordType: 'adjective',
})

const anfangen = saved({
  english: { meanings: [{ meaning: 'to begin' }, { meaning: 'to start' }] },
  headword: 'anfangen',
  lemma: 'anfangen',
  rank: 295,
  slug: 'anfangen',
  verb: {
    conjugation: [
      ...cells('present', ['fange an', 'fängst an', 'fängt an', 'fangen an', 'fangt an', 'fangen an']),
      ...cells('preterite', ['fing an', 'fingst an', 'fing an', 'fingen an', 'fingt an', 'fingen an']),
      ...cells('perfect', ['habe angefangen', 'hast angefangen', 'hat angefangen', 'haben angefangen', 'habt angefangen', 'haben angefangen']),
      { form: 'fang an! / fange an!', person: 'second-singular', tense: 'imperative' },
      { form: 'fangen Sie an!', person: 'formal', tense: 'imperative' },
    ],
    partizip2: 'angefangen',
    present3sg: 'fängt an',
    praeteritum: 'fing an',
    separable: true,
    separablePrefix: 'an',
  },
  wordType: 'verb',
})

const wiedergutmachen = saved({
  headword: 'wiedergutmachen',
  lemma: 'wiedergutmachen',
  rank: 4667,
  slug: 'wiedergutmachen',
  verb: {
    conjugation: cells('present', ['mache wieder gut', 'machst wieder gut', 'macht wieder gut']),
    partizip2: 'wiedergutgemacht',
    present3sg: 'macht wieder gut',
    separable: true,
    separablePrefix: 'wiedergut',
  },
  wordType: 'verb',
})

const reisen = topic({ id: 4, name: 'Reisen', slug: 'reisen' })

function topic(overrides: Partial<TopicTag>): TopicTag {
  return {
    _status: 'published',
    lifecycleStatus: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { description: 'Travel and destinations' },
    id: 1,
    name: 'Thema',
    slug: 'thema',
    sortOrder: 10,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function searchOver(words: Word[], topics: TopicTag[] = []) {
  const find = createInMemoryFind({ words })
  return new SearchService(
    new SearchRepository(find as never),
    { findForBrowse: async () => topics },
    new WordService(),
  )
}

async function resultPage(words: Word[], q: string, page?: number, topics?: TopicTag[]) {
  const result = await searchOver(words, topics).getPage({ q, ...(page && page > 1 ? { page: String(page) } : {}) })
  if (result.kind !== 'page') throw new Error(`expected a page for "${q}", got a redirect`)
  return result.page
}

async function resultSlugs(words: Word[], q: string, topics?: TopicTag[]): Promise<string[]> {
  return (await resultPage(words, q, undefined, topics)).words.map((word) => word.slug)
}

describe('search by any form', () => {
  test('a conjugated form finds its verb: ging finds gehen', async () => {
    expect(await resultSlugs([gehen], 'ging')).toEqual(['gehen'])
  })

  test.each([
    ['Frauen', 'die-frau'],
    ['den Frauen', 'die-frau'],
    ['Männer', 'der-mann'],
    ['Mannen', 'der-mann'],
    ['Manns', 'der-mann'],
    ['besser', 'gut'],
    ['besten', 'gut'],
    ['am besten', 'gut'],
    ['guten', 'gut'],
    ['gute', 'gut'],
  ])('a noun case, declension or comparison form finds its word: %s finds %s', async (q, slug) => {
    expect(await resultSlugs([gehen, frau, mann, gut], q)).toEqual([slug])
  })

  test.each(['bessere', 'besseren', 'bestes'])(
    'a declined comparative or superlative finds its adjective: %s finds gut',
    async (q) => {
      expect(await resultSlugs([gehen, frau, mann, gut], q)).toEqual(['gut'])
    },
  )

  test("a form only Wörter's corpora saw finds its word: seinen finds sein", async () => {
    const sein = saved({
      formsSeen: ['sein', 'seine', 'seinen'],
      headword: 'sein',
      lemma: 'sein',
      rank: 20,
      slug: 'sein-article-determiner',
      wordType: 'article-determiner',
    } as Partial<Word> & Pick<Word, 'headword' | 'lemma' | 'slug' | 'wordType'>)

    expect(await resultSlugs([gehen, sein], 'seinen')).toEqual(['sein-article-determiner'])
  })
})

describe('search by a separable form', () => {
  const words = () => [gehen, frau, gut, anfangen, wiedergutmachen]

  test.each([
    'fängt an',
    'fängt … an',
    'fängt ... an',
    'fängt morgen an',
    'faengt an',
    'fing an',
    'fangen Sie an',
    'anfangen',
    'angefangen',
    'hat angefangen',
    'anzufangen',
    'anfängt',
    'anfing',
  ])('%s finds anfangen', async (q) => {
    expect(await resultSlugs(words(), q)).toEqual(['anfangen'])
  })

  test('a prefix of several words: macht wieder gut, wiedergutzumachen', async () => {
    expect(await resultSlugs(words(), 'macht es wieder gut')).toEqual(['wiedergutmachen'])
    expect(await resultSlugs(words(), 'wiedergutzumachen')).toEqual(['wiedergutmachen'])
  })

  test('the finite verb alone with another particle finds no separable verb', async () => {
    expect(await resultSlugs(words(), 'fängt auf')).toEqual([])
  })
})

describe('search by an English term', () => {
  test('a term matches its words as a whole word, in any case', async () => {
    expect(await resultSlugs([gehen, gut, frau], 'go')).toEqual(['gehen'])
    expect(await resultSlugs([gehen, gut, frau], 'WOMAN')).toEqual(['die-frau'])
    expect(await resultSlugs([gehen, gut, frau, anfangen], 'to begin')).toEqual(['anfangen'])
  })

  test("an English infinitive's to is optional: Wörter writes begin, learners type to begin", async () => {
    const beginnen = saved({
      english: { meanings: [{ meaning: 'begin' }, { meaning: 'start' }] },
      headword: 'beginnen',
      lemma: 'beginnen',
      rank: 400,
      slug: 'beginnen',
      wordType: 'verb',
    })
    const zu = saved({ english: { meanings: [{ meaning: 'to' }] }, headword: 'zu', lemma: 'zu', rank: 10, slug: 'zu', wordType: 'preposition' })

    expect((await resultSlugs([zu, beginnen, gehen], 'to begin'))[0]).toBe('beginnen')
    expect(await resultSlugs([zu, beginnen, gehen], 'to go')).toEqual(['gehen'])
  })

  test('the words of a longer term match too: by train', async () => {
    const fahren = saved({
      english: { meanings: [{ meaning: 'to travel by train' }] },
      headword: 'Bahn fahren',
      lemma: 'Bahn fahren',
      slug: 'bahn-fahren',
      wordType: 'verb',
    })
    expect(await resultSlugs([fahren, gehen], 'by train')).toEqual(['bahn-fahren'])
  })
})

describe('search ranking', () => {
  const seinVerb = saved({
    english: { meanings: [{ meaning: 'to be' }] },
    headword: 'sein',
    lemma: 'sein',
    rank: 2,
    slug: 'sein',
    verb: { conjugation: cells('present', ['bin', 'bist', 'ist', 'sind', 'seid', 'sind']) },
    wordType: 'verb',
  })
  const seinDeterminer = saved({
    adjective: { declension: [{ declension: 'strong', form: 'seine', gender: 'feminine', grammaticalCase: 'nominative' }] },
    english: { meanings: [{ meaning: 'his' }] },
    headword: 'sein',
    lemma: 'sein',
    rank: 65,
    slug: 'sein-article-determiner',
    wordType: 'article-determiner',
  })
  const muelleimer = saved({
    english: { meanings: [{ meaning: 'bin' }] },
    headword: 'der Mülleimer',
    lemma: 'Mülleimer',
    rank: 3000,
    slug: 'der-muelleimer',
    wordType: 'noun',
  })
  const besser = saved({
    english: { meanings: [{ meaning: 'rather' }] },
    headword: 'besser',
    lemma: 'besser',
    rank: 800,
    slug: 'besser',
    wordType: 'adverb',
  })
  const man = saved({ english: { meanings: [{ meaning: 'one' }] }, headword: 'man', lemma: 'man', rank: 20, slug: 'man', wordType: 'pronoun' })
  const mensch = saved({
    english: { meanings: [{ meaning: 'human being' }, { meaning: 'man' }] },
    headword: 'der Mensch',
    lemma: 'Mensch',
    rank: 40,
    slug: 'der-mensch',
    wordType: 'noun',
  })

  test('an ambiguous form lists every word it belongs to, the most frequent first', async () => {
    expect(await resultSlugs([seinDeterminer, seinVerb, gehen], 'sein')).toEqual(['sein', 'sein-article-determiner'])
  })

  test('an exact headword before a form, whatever the rank', async () => {
    expect(await resultSlugs([gut, besser], 'besser')).toEqual(['besser', 'gut'])
  })

  test('a form before an English term, whatever the rank', async () => {
    expect(await resultSlugs([muelleimer, seinVerb], 'bin')).toEqual(['sein', 'der-muelleimer'])
    expect(await resultSlugs([{ ...muelleimer, rank: 1 }, { ...seinVerb, rank: 2 }], 'bin')).toEqual(['sein', 'der-muelleimer'])
  })

  test('a headword before English terms, and English terms by rank', async () => {
    expect(await resultSlugs([mann, mensch, man], 'man')).toEqual(['man', 'der-mensch', 'der-mann'])
  })
})

describe('word search', () => {
  const essen = saved({
    bangla: { meanings: [{ meaning: 'খাওয়া' }], romanizedHelper: 'khaoa' },
    cefrLevel: 'A2',
    english: { meanings: [{ meaning: 'to eat' }] },
    headword: 'essen',
    lemma: 'essen',
    review: { banglaReviewed: true },
    slug: 'essen',
    topicTags: [4],
    wordType: 'verb',
  })
  const deutsche = saved({
    english: { meanings: [{ meaning: 'German (person)' }] },
    headword: 'der Deutsche',
    lemma: 'Deutscher',
    slug: 'der-deutsche',
    wordType: 'noun',
  })

  test.each([
    ['the headword', 'essen'],
    ['an English term', 'eat'],
    ['an approved Bangla meaning', 'খাওয়া'],
    ['the approved romanized helper', 'khaoa'],
    ['the CEFR level', 'A2'],
    ['the word type', 'verbs'],
    ['a topic', 'Reisen'],
  ])('finds a word by %s', async (_label, q) => {
    expect(await resultSlugs([essen, frau], q, [reisen])).toEqual(['essen'])
  })

  test('finds a noun by its headword with the article and by its bare lemma', async () => {
    expect(await resultSlugs([deutsche, frau], 'der Deutsche')).toEqual(['der-deutsche'])
    expect(await resultSlugs([deutsche, frau], 'Deutscher')).toEqual(['der-deutsche'])
  })

  test.each([
    ['der / die / das', 'der', 'der-die-das', 1],
    ['ein / eine', 'ein', 'ein-eine', 6],
    ['alle / alles', 'alle', 'alle-alles', 37],
    ['kein / keine', 'kein', 'kein-keine', 43],
  ])('finds a headword with alternatives by its full spelling: %s', async (headword, lemma, slug, rank) => {
    const word = saved({ headword, lemma, rank, slug, wordType: 'article-determiner' })
    // Words whose own headwords hold the alternatives' parts, ranked ahead.
    const die = saved({ headword: 'die', lemma: 'die', rank: 0, slug: 'die', wordType: 'pronoun' })
    const eine = saved({ headword: 'eine', lemma: 'eine', rank: 0, slug: 'eine', wordType: 'pronoun' })
    expect((await resultSlugs([die, eine, word], headword))[0]).toBe(slug)
    expect((await resultSlugs([die, eine, word], headword.toUpperCase()))[0]).toBe(slug)
  })

  test('finds a word by any umlaut or ß spelling', async () => {
    const maedchen = saved({ headword: 'das Mädchen', lemma: 'Mädchen', slug: 'das-maedchen', wordType: 'noun' })
    const strasse = saved({ headword: 'die Straße', lemma: 'Straße', slug: 'die-strasse', wordType: 'noun' })
    for (const q of ['Mädchen', 'Madchen', 'Maedchen']) {
      expect(await resultSlugs([maedchen, strasse], q)).toEqual(['das-maedchen'])
    }
    expect(await resultSlugs([maedchen, strasse], 'Strasse')).toEqual(['die-strasse'])
  })

  test('finds a word by part of its headword', async () => {
    const bahnhof = saved({ headword: 'der Bahnhof', lemma: 'Bahnhof', slug: 'der-bahnhof', wordType: 'noun' })
    expect(await resultSlugs([bahnhof, frau], 'Bahn')).toEqual(['der-bahnhof'])
  })

  test('never finds a word by Bangla that is not approved', async () => {
    // Saved with the review flag off: the save hook leaves Bangla out of the index.
    const pending = withSearchIndex({ ...essen, review: { banglaReviewed: false } })
    expect(await resultSlugs([pending], 'খাওয়া')).toEqual([])
    expect(await resultSlugs([pending], 'khaoa')).toEqual([])
  })

  test('every token must match: A2 verbs', async () => {
    const lassen = saved({ cefrLevel: 'A2', headword: 'lassen', lemma: 'lassen', slug: 'lassen', wordType: 'verb' })
    const machen = saved({ cefrLevel: 'A1', headword: 'machen', lemma: 'machen', slug: 'machen', wordType: 'verb' })
    const tisch = saved({ cefrLevel: 'A2', headword: 'der Tisch', lemma: 'Tisch', slug: 'der-tisch', wordType: 'noun' })
    expect(await resultSlugs([lassen, machen, tisch], 'A2 verbs')).toEqual(['lassen'])
  })

  test('leaves out archived words', async () => {
    expect(await resultSlugs([{ ...gehen, lifecycleStatus: 'archived' }], 'gehen')).toEqual([])
  })

  test('pages across the tiers: the exact match first, then the rest by rank', async () => {
    const verbs = Array.from({ length: 14 }, (_, index) =>
      saved({ headword: `verb ${index + 1}`, lemma: `verb ${index + 1}`, rank: index + 1, slug: `verb-${index + 1}`, wordType: 'verb' }),
    )
    // A rare noun whose lemma is the query itself: it leads, and is not listed twice.
    const verbsNoun = saved({ headword: 'das Verbs', lemma: 'Verbs', rank: 9000, slug: 'das-verbs', wordType: 'noun' })
    const words = [...verbs, verbsNoun]

    const first = await resultPage(words, 'verbs', 1)
    const second = await resultPage(words, 'verbs', 2)

    expect(first.words.map((word) => word.slug)).toEqual(['das-verbs', ...verbs.slice(0, 11).map((verb) => verb.slug)])
    expect(second.words.map((word) => word.slug)).toEqual(['verb-12', 'verb-13', 'verb-14'])
    expect(second.pagination).toMatchObject({ totalDocs: 15, totalPages: 2 })
  })

  test('pages the results, twelve to a page, in a stable order', async () => {
    const verbs = Array.from({ length: 14 }, (_, index) =>
      saved({ headword: `verb ${index + 1}`, lemma: `verb ${index + 1}`, rank: index + 1, slug: `verb-${index + 1}`, wordType: 'verb' }),
    )
    const second = await resultPage(verbs, 'verbs', 2)
    expect(second.words.map((word) => word.slug)).toEqual(['verb-13', 'verb-14'])
    expect(second.pagination).toEqual({ hasNextPage: false, hasPrevPage: true, page: 2, totalDocs: 14, totalPages: 2 })
  })
})
