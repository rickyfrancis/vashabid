import type { TopicTag, Word } from '@payload-types'
import { describe, expect, test, vi, type Mock } from 'vitest'

import type { WordRepository } from './repository'
import {
  normalizeWordBrowseSearchParams,
  toWordBrowseQuery,
  WordService,
} from './service'

function word(overrides: Partial<Word> = {}): Word {
  return {
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'bread' }] },
    id: 1,
    headword: 'das Brot',
    lemma: 'Brot',
    lifecycleStatus: 'active',
    review: { banglaReviewed: true },
    slug: 'das-brot',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'noun',
    ...overrides,
  }
}

function topic(overrides: Partial<TopicTag> = {}): TopicTag {
  return {
    createdAt: '2026-01-01T00:00:00.000Z',
    lifecycleStatus: 'active',
    english: { description: 'Daily life vocabulary.' },
    id: 10,
    name: 'Alltag',
    slug: 'alltag',
    sortOrder: 10,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function pageResult(overrides: Record<string, unknown> = {}) {
  return {
    docs: [word({ topicTags: [10] })],
    hasNextPage: true,
    hasPrevPage: false,
    limit: 6,
    nextPage: 2,
    page: 1,
    pagingCounter: 1,
    prevPage: null,
    totalDocs: 10,
    totalPages: 2,
    ...overrides,
  }
}

function repository(
  overrides: Partial<{
    findPublishedByIDs: Mock<WordRepository['findPublishedByIDs']>
    findPublishedBySlug: Mock<WordRepository['findPublishedBySlug']>
    findPublishedPage: Mock<WordRepository['findPublishedPage']>
  }> = {},
) {
  return {
    findPublishedByIDs: vi.fn<WordRepository['findPublishedByIDs']>().mockResolvedValue([]),
    findPublishedBySlug: vi.fn<WordRepository['findPublishedBySlug']>().mockResolvedValue(null),
    findPublishedPage: vi.fn<WordRepository['findPublishedPage']>().mockResolvedValue(pageResult()),
    ...overrides,
  }
}

describe('WordService', () => {
  const service = new WordService()

  test('maps only home-safe fields and approved Bangla', () => {
    const result = service.toHomeCard(
      word({
        bangla: { meanings: [{ meaning: ' রুটি ' }] },
        source: { attribution: 'must stay server-side' },
      }),
    )

    expect(result).toEqual({
      cefrLevel: 'A1',
      headword: 'das Brot',
      slug: 'das-brot',
      support: { bangla: 'রুটি', english: 'bread' },
      wordType: 'noun',
    })
    expect(result).not.toHaveProperty('source')
    expect(result).not.toHaveProperty('review')
  })

  test.each([
    { bangla: { meanings: [{ meaning: 'রুটি' }] }, review: { banglaReviewed: false } },
    { bangla: undefined, review: { banglaReviewed: true } },
  ])('never maps missing or unapproved Bangla', (overrides) => {
    expect(service.toHomeCard(word(overrides as Partial<Word>))?.support).toEqual({
      bangla: null,
      english: 'bread',
    })
  })

  describe('an imported word without English terms (379 in Wörter, e.g. das Okay)', () => {
    const okay = () =>
      word({
        batch: 6,
        cefrLevel: 'A1',
        english: { meanings: [] },
        gender: 'das',
        headword: 'das Okay',
        lemma: 'Okay',
        rank: 529,
        review: { banglaReviewed: false },
        slug: 'das-okay',
      })

    test('still gets a home card, a browse card and a related-word card, with no English support', () => {
      expect(service.toHomeCard(okay())).toEqual({
        cefrLevel: 'A1',
        headword: 'das Okay',
        slug: 'das-okay',
        support: { bangla: null, english: null },
        wordType: 'noun',
      })
      expect(service.toBrowseCard(okay(), [])).toEqual({
        article: 'das',
        cefrEstimated: false,
        cefrLevel: 'A1',
        frequency: { batch: 6, rank: 529 },
        headword: 'Okay',
        slug: 'das-okay',
        support: { bangla: null, english: null },
        topics: [],
        wordType: 'noun',
      })
      expect(service.toRelatedWord(okay())).toMatchObject({
        headword: 'Okay',
        slug: 'das-okay',
        support: { bangla: null, english: null },
      })
    })

    test('still gets its detail page, with its identity and an empty list of meanings', () => {
      expect(service.toDetailPage(okay(), [], [])).toMatchObject({
        article: 'das',
        cefrLevel: 'A1',
        frequency: { batch: 6, rank: 529 },
        headword: 'Okay',
        lemma: 'Okay',
        support: {
          bangla: null,
          english: { commonMistakes: [], explanation: null, meanings: [] },
        },
        wordType: 'noun',
      })
    })

    test('treats a document without the English group the same way', () => {
      expect(service.toBrowseCard(okay(), [])?.support.english).toBeNull()
      expect(
        service.toDetailPage({ ...okay(), english: undefined }, [], [])?.support.english.meanings,
      ).toEqual([])
    })
  })

  test.each([
    ['spoken', 'spoken'],
    ['written', 'written'],
    ['neutral', null],
    [null, null],
  ] as const)('a word flagged %s is more common in %s', (registerFlag, moreCommonIn) => {
    expect(
      service.toDetailPage(word({ measures: { registerFlag } }), [], [])?.moreCommonIn,
    ).toBe(moreCommonIn)
  })

  test('says how common a word is in speech and in writing (#272)', () => {
    const measures = { spokenPerMillion: 25.98, writtenPerMillion: 0.4 }

    expect(service.toDetailPage(word({ measures }), [], [])?.usedIn).toEqual({ spoken: 'common', written: 'rare' })
    expect(service.toDetailPage(word({}), [], [])?.usedIn).toBeNull()
  })

  test('rejects a malformed document without a headword', () => {
    expect(service.toHomeCard(word({ headword: '  ' }))).toBeNull()
    expect(service.toBrowseCard(word({ headword: '  ' }), [])).toBeNull()
  })

  test('maps a safe browse card with an article rendered exactly once', () => {
    const result = service.toBrowseCard(
      word({
        bangla: { meanings: [{ meaning: ' রুটি ' }] },
        gender: 'das',
        source: { attribution: 'must stay server-side' },
        topicTags: [10, 99],
      }),
      [topic()],
    )

    expect(result).toEqual({
      article: 'das',
      cefrEstimated: false,
      cefrLevel: 'A1',
      frequency: null,
      headword: 'Brot',
      slug: 'das-brot',
      support: { bangla: 'রুটি', english: 'bread' },
      topics: [{ name: 'Alltag', slug: 'alltag' }],
      wordType: 'noun',
    })
    expect(result).not.toHaveProperty('source')
    expect(result).not.toHaveProperty('review')
    expect(result?.topics[0]).not.toHaveProperty('id')
  })

  test('shows an imported word with its rank, batch and CEFR level, estimated or not', () => {
    const card = service.toBrowseCard(
      word({ batch: 2, cefrEstimated: true, cefrLevel: 'A1', rank: 101 }),
      [],
    )
    const detail = service.toDetailPage(
      word({ batch: 1, cefrEstimated: false, cefrLevel: 'A1', rank: 81 }),
      [],
      [],
    )

    expect(card).toMatchObject({
      cefrEstimated: true,
      cefrLevel: 'A1',
      frequency: { batch: 2, rank: 101 },
    })
    expect(detail).toMatchObject({
      cefrEstimated: false,
      cefrLevel: 'A1',
      frequency: { batch: 1, rank: 81 },
    })
  })

  test('shows no rank or batch for a word written in Vashabid', () => {
    expect(service.toBrowseCard(word(), [])).toMatchObject({
      cefrEstimated: false,
      frequency: null,
    })
    expect(service.toDetailPage(word(), [], [])).toMatchObject({
      cefrEstimated: false,
      frequency: null,
    })
  })

  test('tolerates missing noun gender and optional relationships', () => {
    expect(
      service.toBrowseCard(
        word({ gender: null, topicTags: null }),
        [topic()],
      ),
    ).toMatchObject({ article: null, headword: 'das Brot', topics: [] })
  })

  test('never maps unapproved Bangla into browse cards', () => {
    expect(
      service.toBrowseCard(
        word({
          bangla: { meanings: [{ meaning: 'গোপন' }] },
          review: { banglaReviewed: false },
        }),
        [],
      )?.support,
    ).toEqual({ bangla: null, english: 'bread' })
  })

  test('maps a complete learner-safe detail page and ordered related words', () => {
    const result = service.toDetailPage(
      word({
        bangla: {
          commonMistakes: [{ mistake: ' ভুল ' }],
          explanation: ' বাংলা ব্যাখ্যা ',
          meanings: [{ meaning: ' রুটি ' }, { meaning: ' ' }],
          pronunciationHints: [{ hint: ' দীর্ঘ ও ' }],
        },
        english: {
          commonMistakes: [{ mistake: ' Wrong article ' }],
          explanation: ' Bread as food. ',
          meanings: [{ meaning: ' bread ' }, { meaning: ' loaf ' }],
        },
        gender: 'das',
        ipa: ' /bʁoːt/ ',
        pluralForm: ' die Brote ',
        relatedWords: [2, 2, 1, 3, 99],
        source: { attribution: 'must stay server-side' },
        topicTags: [10, 88],
      }),
      [topic()],
      [
        word({ headword: '', id: 3, lemma: '', slug: 'invalid' }),
        word({
          bangla: { meanings: [{ meaning: ' করা ' }] },
          id: 2,
          headword: 'machen',
          lemma: 'machen',
          slug: 'machen',
          wordType: 'verb',
        }),
        word({ id: 4, headword: 'extra', lemma: 'extra', slug: 'extra' }),
      ],
    )

    expect(result).toMatchObject({
      article: 'das',
      headword: 'Brot',
      pronunciation: { ipa: '/bʁoːt/', recordingUrl: null },
      noun: { gender: 'das', pluralForm: 'die Brote' },
      relatedWords: [
        {
          article: null,
          headword: 'machen',
          slug: 'machen',
          support: { bangla: 'করা', english: 'bread' },
        },
      ],
      support: {
        bangla: {
          commonMistakes: ['ভুল'],
          explanation: 'বাংলা ব্যাখ্যা',
          meanings: ['রুটি'],
          pronunciationHints: ['দীর্ঘ ও'],
        },
        english: {
          commonMistakes: ['Wrong article'],
          explanation: 'Bread as food.',
          meanings: ['bread', 'loaf'],
        },
      },
      topics: [{ name: 'Alltag', slug: 'alltag' }],
    })
    expect(result).not.toHaveProperty('source')
    expect(result).not.toHaveProperty('review')
    expect(result?.relatedWords[0]).not.toHaveProperty('id')
  })

  test('maps every usage label of the word in order', () => {
    const labelled = service.toDetailPage(
      word({ usageLabels: ['colloquial', 'austrian'] }),
      [],
      [],
    )
    const neutral = service.toDetailPage(word({ usageLabels: null }), [], [])

    expect(labelled?.usageLabels).toEqual(['colloquial', 'austrian'])
    expect(neutral?.usageLabels).toEqual([])
    expect(labelled).not.toHaveProperty('register')
    expect(labelled).not.toHaveProperty('usefulnessScore')
  })

  test('tolerates absent optional detail fields and gates all Bangla content', () => {
    const result = service.toDetailPage(
      word({
        bangla: {
          commonMistakes: [{ mistake: 'secret' }],
          explanation: 'secret',
          meanings: [{ meaning: 'গোপন' }],
          pronunciationHints: [{ hint: 'secret' }],
        },
        gender: null,
        ipa: null,
        headword: 'arbeiten',
        lemma: 'arbeiten',
        pluralForm: null,
        review: { banglaReviewed: false },
        wordType: 'verb',
      }),
      [],
      [],
    )

    expect(result).toMatchObject({
      article: null,
      headword: 'arbeiten',
      noun: null,
      pronunciation: { ipa: null },
      relatedWords: [],
      support: { bangla: null },
      topics: [],
    })
  })

  test('rejects malformed details without a headword or lemma', () => {
    expect(service.toDetailPage(word({ headword: ' ' }), [], [])).toBeNull()
    expect(service.toDetailPage(word({ lemma: ' ' }), [], [])).toBeNull()
  })
})

describe('browse filter normalization', () => {
  test('accepts the supported single-value URL contract', () => {
    expect(
      normalizeWordBrowseSearchParams({
        level: 'A2',
        page: '2',
        topic: 'alltag',
        type: 'noun',
      }),
    ).toEqual({
      filters: { level: 'A2', page: 2, topic: 'alltag', type: 'noun' },
      isCanonical: true,
    })
  })

  test.each(['article-determiner', 'preposition-contraction', 'particle'])(
    'accepts Wörter\'s part of speech %s as a type filter',
    (type) => {
      expect(normalizeWordBrowseSearchParams({ type })).toEqual({
        filters: { page: 1, type },
        isCanonical: true,
      })
    },
  )

  test.each([
    [{ level: ['A1', 'A2'] }, { page: 1 }],
    [{ level: 'a1' }, { page: 1 }],
    [{ page: '0' }, { page: 1 }],
    [{ page: '01' }, { page: 1 }],
    [{ page: 'word' }, { page: 1 }],
    [{ topic: ' alltag ' }, { page: 1 }],
    [{ type: 'article' }, { page: 1 }],
    [{ type: 'phrase' }, { page: 1 }],
    [{ type: 'idiom' }, { page: 1 }],
    [{ extra: 'value' }, { page: 1 }],
  ])('rejects noncanonical parameters %#', (searchParams, filters) => {
    expect(normalizeWordBrowseSearchParams(searchParams)).toEqual({
      filters,
      isCanonical: false,
    })
  })

  test('omits defaults when creating canonical queries', () => {
    expect(
      toWordBrowseQuery({ level: 'B1', page: 1, topic: 'reisen' }),
    ).toEqual({ level: 'B1', topic: 'reisen' })
    expect(toWordBrowseQuery({ page: 3, type: 'verb' })).toEqual({
      page: '3',
      type: 'verb',
    })
  })
})

describe('word browse orchestration', () => {
  test('resolves the topic and returns a safe paginated page', async () => {
    const wordRepository = repository()
    const topicRepository = {
      findForBrowse: vi.fn().mockResolvedValue([topic()]),
    }
    const service = new WordService(wordRepository, topicRepository)

    const result = await service.getBrowsePage({
      level: 'A1',
      topic: 'alltag',
      type: 'noun',
    })

    expect(wordRepository.findPublishedPage).toHaveBeenCalledWith({
      cefrLevel: 'A1',
      page: 1,
      topicId: 10,
      wordType: 'noun',
    })
    expect(result).toMatchObject({
      kind: 'page',
      page: {
        filters: { level: 'A1', page: 1, topic: 'alltag', type: 'noun' },
        pagination: { page: 1, totalDocs: 10, totalPages: 2 },
        words: [{ article: null, headword: 'das Brot' }],
      },
    })
  })

  test('canonicalizes an unknown or unpublished topic without querying words', async () => {
    const wordRepository = repository({ findPublishedPage: vi.fn() })
    const service = new WordService(wordRepository, {
      findForBrowse: vi.fn().mockResolvedValue([topic()]),
    })

    await expect(
      service.getBrowsePage({ level: 'A1', topic: 'private-topic' }),
    ).resolves.toEqual({ kind: 'redirect', query: { level: 'A1' } })
    expect(wordRepository.findPublishedPage).not.toHaveBeenCalled()
  })

  test('redirects an out-of-range page to the last available page', async () => {
    const service = new WordService(
      repository({
        findPublishedPage: vi.fn().mockResolvedValue(
          pageResult({ docs: [], hasNextPage: false, page: 9 }),
        ),
      }),
      { findForBrowse: vi.fn().mockResolvedValue([]) },
    )

    await expect(service.getBrowsePage({ page: '9', type: 'verb' })).resolves.toEqual(
      { kind: 'redirect', query: { page: '2', type: 'verb' } },
    )
  })

  test('keeps an empty result set on canonical page one', async () => {
    const service = new WordService(
      repository({
        findPublishedPage: vi.fn().mockResolvedValue(
          pageResult({
            docs: [],
            hasNextPage: false,
            totalDocs: 0,
            totalPages: 0,
          }),
        ),
      }),
      { findForBrowse: vi.fn().mockResolvedValue([]) },
    )

    await expect(service.getBrowsePage({})).resolves.toMatchObject({
      kind: 'page',
      page: {
        filters: { page: 1 },
        pagination: { page: 1, totalDocs: 0, totalPages: 0 },
        words: [],
      },
    })
  })
})

function grammarRepository(topics: unknown[] = []) {
  return { findPublishedByRelatedWordID: vi.fn().mockResolvedValue(topics) }
}

function scenarioRepository(scenarios: unknown[] = []) {
  return { findPublishedByKeyWordID: vi.fn().mockResolvedValue(scenarios) }
}

describe('word detail orchestration', () => {
  test('names the detailed word types, with the main type first where Wörter leaves it out (#236)', async () => {
    const page = (overrides: Partial<Word>) => new WordService().toDetailPage(word(overrides), [], [])

    expect(page({ detailedWordTypes: ['subjunktion', 'praeposition'], wordType: 'preposition' })).toMatchObject({
      detailedWordTypes: ['subjunktion', 'praeposition'],
      wordType: 'preposition',
    })
    expect(page({ detailedWordTypes: ['gradpartikel'], wordType: 'preposition' })?.detailedWordTypes).toEqual(['praeposition', 'gradpartikel'])
    expect(page({})?.detailedWordTypes).toEqual([])
  })

  test('loads one word and resolves only its related IDs', async () => {
    const detail = word({ relatedWords: [4, 2, 4] })
    const wordRepository = repository({
      findPublishedByIDs: vi
        .fn()
        .mockResolvedValue([word({ id: 2, slug: 'machen' })]),
      findPublishedBySlug: vi.fn().mockResolvedValue(detail),
    })
    const topicRepository = {
      findForBrowse: vi.fn().mockResolvedValue([topic()]),
    }
    const grammar = grammarRepository([
      {
        cefrLevel: 'A1',
        name: 'Bestimmter Artikel',
        slug: 'bestimmter-artikel',
      },
    ])
    const scenarios = scenarioRepository([
      {
        cefrLevel: 'A1',
        situationType: 'everyday',
        slug: 'im-cafe-bestellen',
        title: 'Im Café bestellen',
      },
    ])
    const service = new WordService(
      wordRepository,
      topicRepository,
      grammar as never,
      scenarios as never,
      undefined,
      undefined,
      { findPublishedByWordID: vi.fn().mockResolvedValue([]) },
    )

    await expect(service.getDetailPage('das-brot')).resolves.toMatchObject({
      grammar: [
        {
          cefrLevel: 'A1',
          name: 'Bestimmter Artikel',
          slug: 'bestimmter-artikel',
        },
      ],
      scenarios: [
        {
          cefrLevel: 'A1',
          situationType: 'everyday',
          slug: 'im-cafe-bestellen',
          title: 'Im Café bestellen',
        },
      ],
      slug: 'das-brot',
    })
    expect(grammar.findPublishedByRelatedWordID).toHaveBeenCalledWith(1)
    expect(scenarios.findPublishedByKeyWordID).toHaveBeenCalledWith(1)
    expect(wordRepository.findPublishedBySlug).toHaveBeenCalledWith('das-brot')
    expect(wordRepository.findPublishedByIDs).toHaveBeenCalledWith([4, 2])
    expect(topicRepository.findForBrowse).toHaveBeenCalledOnce()
  })

  test('returns null without loading topics or relationships when absent', async () => {
    const wordRepository = repository()
    const topicRepository = { findForBrowse: vi.fn() }
    const grammar = grammarRepository()
    const service = new WordService(
      wordRepository,
      topicRepository,
      grammar as never,
    )

    await expect(service.getDetailPage('missing')).resolves.toBeNull()
    expect(wordRepository.findPublishedByIDs).not.toHaveBeenCalled()
    expect(topicRepository.findForBrowse).not.toHaveBeenCalled()
    expect(grammar.findPublishedByRelatedWordID).not.toHaveBeenCalled()
  })
})
