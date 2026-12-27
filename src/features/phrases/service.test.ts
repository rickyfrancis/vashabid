import type { Phrase } from '@payload-types'
import type { PaginatedDocs } from 'payload'
import { describe, expect, test } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import type { PhrasePageQuery, PhraseRepositoryPort, PhraseWord, PhraseWordRepositoryPort } from './repository'
import { PhraseService } from './service'

let nextID = 1
function phrase(overrides: Partial<Phrase> & Pick<Phrase, 'phrase' | 'slug'>): Phrase {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    id: nextID++,
    lifecycleStatus: 'active',
    type: 'expression',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const esGibt = phrase({
  english: { terms: [{ term: 'there is, there are' }] },
  measures: { sort: 0 },
  phrase: 'es gibt',
  slug: 'es-gibt',
  type: 'idiom',
  words: [
    { headword: false, word: 6 },
    { headword: true, word: 50 },
  ],
})
const sorry = phrase({
  english: { terms: [{ term: "I'm sorry" }, { term: 'I am sorry' }] },
  example: {
    englishTranslation: "I'm sorry I'm late.",
    germanSentence: 'Es tut mir leid, dass ich zu spät bin.',
    kind: 'learner-sentence',
    sourceId: 1234,
  },
  germanNote: 'Entschuldigung',
  measures: { sort: 33 },
  phrase: 'es tut mir leid',
  slug: 'es-tut-mir-leid',
  type: 'fixed-phrase',
  types: ['fixed-phrase', 'expression'],
  usageLabels: [],
  variants: [{ variant: 'tut mir leid' }],
  words: [
    { headword: false, word: 6 },
    { headword: false, word: 40 },
    { headword: true, word: 145 },
    // Archived: left out.
    { headword: false, word: 6012 },
  ],
})
const saying = phrase({
  measures: { sort: 899 },
  phrase: 'Mir nichts, dir nichts',
  slug: 'mir-nichts-dir-nichts',
  type: 'saying',
  usageLabels: ['outdated'],
})

const words: (PhraseWord & { linkable?: boolean })[] = [
  { headword: 'es', id: 6, mainPhrase: {}, slug: 'es' },
  { headword: 'mir', id: 40, mainPhrase: {}, slug: 'mir' },
  { headword: 'geben', id: 50, mainPhrase: {}, slug: 'geben' },
  { headword: 'leid', id: 145, mainPhrase: { english: "I'm sorry", phrase: 'es tut mir leid' }, slug: 'leid' },
  { headword: 'die Ordnung', id: 212, mainPhrase: { english: null, phrase: 'in Ordnung' }, slug: 'die-ordnung' },
]

const sentenceWords: SentenceWord[] = [
  ...words.map(({ headword, id, slug }) => ({ headword, id, linkable: true, slug })),
  { headword: '', id: 6012, linkable: false, slug: '' },
]

/** In-memory phrases, as the repository reads them: published, active, most frequent first. */
function phraseRepository(stored: Phrase[] = [esGibt, sorry, saying]): PhraseRepositoryPort & {
  queries: PhrasePageQuery[]
} {
  const queries: PhrasePageQuery[] = []
  return {
    queries,
    async findPublishedBySlug(slug) {
      return stored.find((entry) => entry.slug === slug) ?? null
    },
    async findPublishedPage(query): Promise<PaginatedDocs<Phrase>> {
      queries.push(query)
      const matching = stored.filter(
        (entry) =>
          query.wordID === undefined ||
          (entry.words ?? []).some(({ word }) => (typeof word === 'number' ? word : word?.id) === query.wordID),
      )
      const totalPages = Math.max(1, Math.ceil(matching.length / query.limit))
      const docs = matching.slice((query.page - 1) * query.limit, query.page * query.limit)
      return {
        docs,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
        limit: query.limit,
        nextPage: query.page < totalPages ? query.page + 1 : null,
        page: query.page,
        pagingCounter: (query.page - 1) * query.limit + 1,
        prevPage: query.page > 1 ? query.page - 1 : null,
        totalDocs: matching.length,
        totalPages,
      }
    },
    async findPublishedByPhrase(text) {
      return stored.find((entry) => entry.phrase === text) ?? null
    },
  }
}

const wordRepository: PhraseWordRepositoryPort = {
  async findByIDs(ids) {
    return sentenceWords.filter((word) => ids.includes(word.id))
  },
  async findPublishedBySlug(slug) {
    return words.find((word) => word.slug === slug) ?? null
  },
}

function service(stored?: Phrase[]) {
  const phrases = phraseRepository(stored)
  return { phrases, service: new PhraseService(phrases, wordRepository) }
}

describe('PhraseService: the phrase list', () => {
  test("lists Wörter's phrases most frequent first, each with its first English term", async () => {
    const result = await service().service.getListPage({})

    expect(result).toEqual({
      kind: 'page',
      page: {
        filters: { page: 1 },
        pagination: { hasNextPage: false, hasPrevPage: false, page: 1, totalDocs: 3, totalPages: 1 },
        phrases: [
          { english: 'there is, there are', phrase: 'es gibt', slug: 'es-gibt', type: 'idiom', usageLabels: [] },
          { english: "I'm sorry", phrase: 'es tut mir leid', slug: 'es-tut-mir-leid', type: 'fixed-phrase', usageLabels: [] },
          { english: null, phrase: 'Mir nichts, dir nichts', slug: 'mir-nichts-dir-nichts', type: 'saying', usageLabels: ['outdated'] },
        ],
        word: null,
      },
    })
  })

  test('filtered by a word: only the phrases with the word, by one query on its id', async () => {
    const { phrases, service: phraseService } = service()

    const result = await phraseService.getListPage({ word: 'mir' })

    expect(result).toMatchObject({
      kind: 'page',
      page: {
        filters: { page: 1, word: 'mir' },
        phrases: [{ slug: 'es-tut-mir-leid' }],
        word: { headword: 'mir', slug: 'mir' },
      },
    })
    expect(phrases.queries).toEqual([expect.objectContaining({ page: 1, wordID: 40 })])
  })

  test('a query that is not canonical redirects: page 1, an unknown word, an unknown parameter, a page past the last', async () => {
    const { service: phraseService } = service()

    expect(await phraseService.getListPage({ page: '1', word: 'mir' })).toEqual({ kind: 'redirect', query: { word: 'mir' } })
    expect(await phraseService.getListPage({ word: 'nowhere' })).toEqual({ kind: 'redirect', query: {} })
    expect(await phraseService.getListPage({ sort: 'phrase' })).toEqual({ kind: 'redirect', query: {} })
    expect(await phraseService.getListPage({ page: 'two' })).toEqual({ kind: 'redirect', query: {} })
    expect(await phraseService.getListPage({ page: '4' })).toEqual({ kind: 'redirect', query: {} })
    expect(await phraseService.getListPage({ page: '4', word: 'mir' })).toEqual({ kind: 'redirect', query: { word: 'mir' } })
  })
})

describe('PhraseService: a phrase page', () => {
  test('the phrase with its variants, types, English, German note, example, and its words linked to their pages', async () => {
    expect(await service().service.getDetailPage('es-tut-mir-leid')).toEqual({
      english: ["I'm sorry", 'I am sorry'],
      example: { english: "I'm sorry I'm late.", german: 'Es tut mir leid, dass ich zu spät bin.' },
      germanNote: 'Entschuldigung',
      phrase: 'es tut mir leid',
      slug: 'es-tut-mir-leid',
      type: 'fixed-phrase',
      types: ['fixed-phrase', 'expression'],
      usageLabels: [],
      variants: ['tut mir leid'],
      // The archived word is left out.
      words: [
        { headword: 'es', isHeadword: false, slug: 'es' },
        { headword: 'mir', isHeadword: false, slug: 'mir' },
        { headword: 'leid', isHeadword: true, slug: 'leid' },
      ],
    })
  })

  test("an editor's primary type comes first; the other types follow without repeating it", async () => {
    const edited = { ...sorry, type: 'proverb' as const, types: ['fixed-phrase', 'expression', 'proverb'] as Phrase['types'] }
    const retyped = { ...sorry, type: 'proverb' as const }

    expect((await service([edited]).service.getDetailPage('es-tut-mir-leid'))?.types).toEqual([
      'proverb',
      'fixed-phrase',
      'expression',
    ])
    expect(await service([retyped]).service.getDetailPage('es-tut-mir-leid')).toMatchObject({
      type: 'proverb',
      types: ['proverb', 'fixed-phrase', 'expression'],
    })
  })

  test('a phrase without an example or types has none; an unknown slug has no page', async () => {
    expect(await service().service.getDetailPage('mir-nichts-dir-nichts')).toMatchObject({
      english: [],
      example: null,
      germanNote: null,
      types: ['saying'],
      usageLabels: ['outdated'],
      variants: [],
      words: [],
    })
    expect(await service().service.getDetailPage('nowhere')).toBeNull()
  })
})

/**
 * A word deleted from the database: its rows in phrases' words keep a null
 * word (`ON DELETE SET NULL`), which the generated type doesn't allow for.
 */
const deletedWord = null as unknown as number
const sorryAfterDeletion: Phrase = {
  ...sorry,
  words: [{ headword: false, word: deletedWord }, ...(sorry.words ?? [])],
}

describe('PhraseService: a phrase holding a deleted word', () => {
  test('its page lists its other words', async () => {
    const page = await service([esGibt, sorryAfterDeletion, saying]).service.getDetailPage('es-tut-mir-leid')

    expect(page?.words.map((word) => word.slug)).toEqual(['es', 'mir', 'leid'])
  })

  test("it stays in the word page's list and the filtered list", async () => {
    const { service: phrases } = service([esGibt, sorryAfterDeletion, saying])

    expect((await phrases.getWordPhrases('leid'))?.phrases.map((card) => card.slug)).toEqual(['es-tut-mir-leid'])
    expect(await phrases.getListPage({ word: 'leid' })).toMatchObject({
      kind: 'page',
      page: { phrases: [{ slug: 'es-tut-mir-leid' }] },
    })
  })
})

describe("PhraseService: a word page's phrases", () => {
  test('the main phrase, linked to its phrase page, and the phrases with the word, most frequent first', async () => {
    expect(await service().service.getWordPhrases('leid')).toEqual({
      mainPhrase: { english: "I'm sorry", phrase: 'es tut mir leid', slug: 'es-tut-mir-leid' },
      phrases: [
        { english: "I'm sorry", phrase: 'es tut mir leid', slug: 'es-tut-mir-leid', type: 'fixed-phrase', usageLabels: [] },
      ],
      total: 1,
      wordSlug: 'leid',
    })
  })

  test('a main phrase without a phrase page is shown unlinked; a word without one has none', async () => {
    expect(await service().service.getWordPhrases('die-ordnung')).toMatchObject({
      mainPhrase: { english: null, phrase: 'in Ordnung', slug: null },
      phrases: [],
      total: 0,
    })
    expect(await service().service.getWordPhrases('es')).toMatchObject({ mainPhrase: null, total: 2 })
  })

  test('only the first phrases, from one query on the word, with the total for the link to the rest', async () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      phrase({ measures: { sort: index }, phrase: `es ${index}`, slug: `es-${index}`, words: [{ headword: false, word: 6 }] }),
    )
    const { phrases, service: phraseService } = service(many)

    const result = await phraseService.getWordPhrases('es')

    expect(result?.phrases.map((card) => card.slug)).toEqual(many.slice(0, 10).map((entry) => entry.slug))
    expect(result?.total).toBe(12)
    expect(phrases.queries).toEqual([{ limit: 10, page: 1, wordID: 6 }])
  })

  test('a word that is not published has no phrases section', async () => {
    expect(await service().service.getWordPhrases('nowhere')).toBeNull()
  })
})

describe('PhraseService: reviewed Bangla (#43)', () => {
  const bangla = { exampleTranslation: 'দেরির জন্য দুঃখিত।', explanation: 'ক্ষমা চাওয়া', meaning: 'দুঃখিত' }
  const translated = (banglaReviewed: boolean) => service([{ ...sorry, bangla, review: { banglaReviewed } }]).service

  test('is on the phrase’s card, its page and a word’s main phrase', async () => {
    const list = await translated(true).getListPage({})
    expect(list).toMatchObject({ page: { phrases: [{ banglaMeaning: 'দুঃখিত' }] } })
    expect(await translated(true).getDetailPage('es-tut-mir-leid')).toMatchObject({
      banglaExplanation: 'ক্ষমা চাওয়া',
      banglaMeaning: 'দুঃখিত',
      example: { banglaTranslation: 'দেরির জন্য দুঃখিত।' },
    })
    expect(await translated(true).getWordPhrases('leid')).toMatchObject({
      mainPhrase: { banglaMeaning: 'দুঃখিত' },
      phrases: [{ banglaMeaning: 'দুঃখিত' }],
    })
  })

  test('is left out of a word page for an English reader, and everywhere while unreviewed', async () => {
    const english = await translated(true).getWordPhrases('leid', { bangla: false })
    const unreviewed = [
      await translated(false).getListPage({}),
      await translated(false).getDetailPage('es-tut-mir-leid'),
      await translated(false).getWordPhrases('leid'),
    ]

    expect(JSON.stringify([english, unreviewed])).not.toMatch(/[ঀ-৿]/)
  })
})
