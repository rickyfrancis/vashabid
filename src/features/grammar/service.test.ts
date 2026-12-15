import type { GrammarTopic, TopicTag, Word } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { richTextParagraphs } from '@/lib/payload/fields'
import {
  GrammarService,
  normalizeGrammarBrowseSearchParams,
  toGrammarBrowseQuery,
} from './service'

const topicTag = (overrides: Partial<TopicTag> = {}): TopicTag =>
  ({
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { description: 'Grammar patterns.' },
    id: 5,
    name: 'Grammatik',
    slug: 'grammatik',
    sortOrder: 50,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }) as TopicTag

const topic = (overrides: Partial<GrammarTopic> = {}): GrammarTopic =>
  ({
    _status: 'published',
    bangla: {
      commonMistakes: [{ mistake: 'ভুল সহায়ক ক্রিয়া।' }],
      explanation: richTextParagraphs('সহায়ক ক্রিয়া haben বা sein।'),
    },
    category: 'Verbs: past',
    cefrLevel: 'A2',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: {
      commonMistakes: [{ mistake: 'Using haben with verbs of movement.' }],
      explanations: [
        { explanation: richTextParagraphs('The Perfekt combines haben or sein.'), id: 'e1' },
        { explanation: richTextParagraphs('Verbs of movement take sein.'), id: 'e2' },
      ],
    },
    englishTitle: 'Perfekt with haben and sein',
    examples: [
      {
        banglaExplanation: 'গতিবাচক, তাই sein।',
        englishExplanation: 'reisen expresses movement.',
        germanSentence: 'Ich bin gereist.',
      },
    ],
    firstBatch: 4,
    id: 1,
    lifecycleStatus: 'active',
    links: [
      { id: 'l1', title: 'Das Perfekt', url: 'https://example.org/perfekt' },
      { id: 'l2', title: 'Not a web link', url: 'javascript:alert(1)' },
    ],
    name: 'Perfekt mit haben und sein',
    order: 24,
    prerequisites: [2, 3],
    relatedWords: [],
    review: { banglaReviewed: true, englishReviewed: true, germanReviewed: true },
    sentenceShare: 6.5,
    slug: 'perfekt-mit-haben-und-sein',
    summary: 'The Perfekt is haben or sein plus the past participle.',
    topicTags: [5],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }) as GrammarTopic

const seinHaben = topic({
  cefrLevel: 'A1',
  englishTitle: 'sein and haben',
  id: 2,
  name: 'sein und haben',
  order: 6,
  prerequisites: [],
  slug: 'sein-haben',
})
const verbSecond = topic({
  cefrLevel: 'A1',
  englishTitle: 'The verb in second position',
  id: 3,
  name: 'Verbzweitstellung',
  order: 9,
  prerequisites: [],
  slug: 'verb-second',
})

const word = (overrides: Partial<Word> = {}): Word =>
  ({
    _status: 'published',
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'to travel' }] },
    id: 30,
    headword: 'reisen',
    lemma: 'reisen',
    lifecycleStatus: 'active',
    slug: 'reisen',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'verb',
    ...overrides,
  }) as Word

function createService({
  browse = [seinHaben, verbSecond, topic()],
  exercises = [] as unknown[],
  scenarios = [] as unknown[],
  topics = [topicTag()],
  words = [] as Word[],
}: {
  browse?: GrammarTopic[]
  exercises?: unknown[]
  scenarios?: unknown[]
  topics?: TopicTag[]
  words?: Word[]
} = {}) {
  const grammarRepository = {
    findPublishedByIDs: vi.fn().mockResolvedValue([seinHaben, verbSecond]),
    findPublishedBySlug: vi.fn().mockResolvedValue(topic()),
    findPublishedForBrowse: vi.fn().mockResolvedValue(browse),
    findPublishedTitles: vi.fn().mockResolvedValue([seinHaben, verbSecond, topic()]),
  }
  const topicRepository = { findForBrowse: vi.fn().mockResolvedValue(topics) }
  const wordRepository = {
    findPublishedByIDs: vi.fn().mockResolvedValue(words),
  }
  const wordService = {
    toRelatedWord: vi.fn((value: Word) => ({
      article: null,
      cefrLevel: value.cefrLevel,
      headword: value.headword,
      slug: value.slug,
      support: { bangla: null, english: 'to travel' },
      wordType: value.wordType,
    })),
  }

  const scenarioRepository = {
    findPublishedByGrammarTopicID: vi.fn().mockResolvedValue(scenarios),
  }
  const exerciseRepository = {
    findPublishedByTopicID: vi.fn().mockResolvedValue(exercises),
  }

  return {
    exerciseRepository,
    grammarRepository,
    scenarioRepository,
    service: new GrammarService(
      grammarRepository as never,
      topicRepository as never,
      wordRepository as never,
      wordService as never,
      scenarioRepository as never,
      exerciseRepository as never,
      { findPublishedByGrammarTopicID: vi.fn().mockResolvedValue([]) },
    ),
    topicRepository,
    wordRepository,
    wordService,
  }
}

describe('normalizeGrammarBrowseSearchParams', () => {
  test('accepts a canonical filtered query', () => {
    expect(normalizeGrammarBrowseSearchParams({ level: 'A2', topic: 'grammatik' })).toEqual({
      filters: { level: 'A2', topic: 'grammatik' },
      isCanonical: true,
    })
  })

  test('has no filters by default', () => {
    expect(normalizeGrammarBrowseSearchParams({})).toEqual({ filters: {}, isCanonical: true })
  })

  test.each([
    ['an unknown query key', { unknown: 'x' }],
    ['a page: the list has every topic on one page', { page: '2' }],
    ['a repeated value', { level: ['A1', 'A2'] }],
    ['untrimmed whitespace', { level: ' A1' }],
    ['an invalid level', { level: 'Z9' }],
  ])('treats %s as non-canonical', (_label, params) => {
    expect(normalizeGrammarBrowseSearchParams(params).isCanonical).toBe(false)
  })

  test('drops an invalid level but keeps the rest of the query', () => {
    expect(normalizeGrammarBrowseSearchParams({ level: 'Z9', topic: 'grammatik' })).toEqual({
      filters: { topic: 'grammatik' },
      isCanonical: false,
    })
  })
})

describe('toGrammarBrowseQuery', () => {
  test('omits empty filters so the canonical URL stays short', () => {
    expect(toGrammarBrowseQuery({})).toEqual({})
    expect(toGrammarBrowseQuery({ level: 'A2', topic: 'grammatik' })).toEqual({
      level: 'A2',
      topic: 'grammatik',
    })
  })
})

describe('GrammarService.toBrowseCard', () => {
  test('shows the titles, the learning order, the summary and the prerequisites', () => {
    const card = createService().service.toBrowseCard(topic(), [topicTag()], [seinHaben, verbSecond])

    expect(card).toEqual({
      category: 'Verbs: past',
      cefrLevel: 'A2',
      englishTitle: 'Perfekt with haben and sein',
      mark: null,
      name: 'Perfekt mit haben und sein',
      order: 24,
      prerequisites: [
        { cefrLevel: 'A1', englishTitle: 'sein and haben', slug: 'sein-haben' },
        { cefrLevel: 'A1', englishTitle: 'The verb in second position', slug: 'verb-second' },
      ],
      slug: 'perfekt-mit-haben-und-sein',
      support: {
        bangla: 'সহায়ক ক্রিয়া haben বা sein।',
        english: 'The Perfekt is haben or sein plus the past participle.',
      },
      topics: [{ name: 'Grammatik', slug: 'grammatik' }],
    })
  })

  test('withholds Bangla until the Bangla review flag is set', () => {
    const card = createService().service.toBrowseCard(topic({ review: { banglaReviewed: false } }), [])

    expect(card?.support.bangla).toBeNull()
  })

  test('leaves out prerequisites that are not published', () => {
    const card = createService().service.toBrowseCard(topic(), [], [verbSecond])

    expect(card?.prerequisites?.map((prerequisite) => prerequisite.slug)).toEqual(['verb-second'])
  })

  test.each([
    ['a blank German title', { name: '   ' }],
    ['a blank English title', { englishTitle: '  ' }],
    ['a blank summary', { summary: '  ' }],
  ])('rejects %s', (_label, overrides) => {
    expect(createService().service.toBrowseCard(topic(overrides as Partial<GrammarTopic>), [])).toBeNull()
  })

  test('ignores topic tags that are not published', () => {
    expect(createService().service.toBrowseCard(topic(), [])?.topics).toEqual([])
  })

  test('says nothing about prerequisites when they were not loaded (search cards)', () => {
    expect(createService().service.toBrowseCard(topic(), [])?.prerequisites).toBeNull()
    expect(createService().service.toBrowseCard(topic({ prerequisites: [] }), [], [])?.prerequisites).toEqual([])
  })
})

describe('GrammarService.toDetailPage', () => {
  test("shows Wörter's fields: explanations in order, prerequisites, outside links and the measured figures", () => {
    const detail = createService().service.toDetailPage(topic(), [topicTag()], [], [], [verbSecond, seinHaben])

    expect(detail).toMatchObject({
      category: 'Verbs: past',
      cefrLevel: 'A2',
      englishTitle: 'Perfekt with haben and sein',
      firstBatch: 4,
      links: [{ title: 'Das Perfekt', url: 'https://example.org/perfekt' }],
      name: 'Perfekt mit haben und sein',
      order: 24,
      prerequisites: [
        { cefrLevel: 'A1', englishTitle: 'sein and haben', slug: 'sein-haben' },
        { cefrLevel: 'A1', englishTitle: 'The verb in second position', slug: 'verb-second' },
      ],
      sentenceShare: 6.5,
      summary: 'The Perfekt is haben or sein plus the past participle.',
    })
    expect(detail?.support.english.explanations).toEqual([
      { credit: null, text: richTextParagraphs('The Perfekt combines haben or sein.') },
      { credit: null, text: richTextParagraphs('Verbs of movement take sein.') },
    ])
  })

  test('each explanation keeps its own credit, also after one without text is left out', () => {
    const explanations = [
      { explanation: richTextParagraphs(' '), sourceTitle: 'Left out' },
      {
        explanation: richTextParagraphs('From a textbook.'),
        sourceLicense: 'CC BY 4.0',
        sourceTitle: 'Das Perfekt',
        sourceUrl: 'https://example.org/perfekt',
      },
      { explanation: richTextParagraphs('Our own.'), sourceLicense: null, sourceTitle: null, sourceUrl: null },
    ]
    const detail = createService().service.toDetailPage(
      topic({ english: { commonMistakes: [], explanations } } as Partial<GrammarTopic>),
      [],
      [],
    )

    expect(detail?.support.english.explanations.map((explanation) => explanation.credit)).toEqual([
      { license: 'CC BY 4.0', title: 'Das Perfekt', url: 'https://example.org/perfekt' },
      null,
    ])
  })

  test('maps aligned examples and approved Bangla support', () => {
    const detail = createService().service.toDetailPage(topic(), [topicTag()], [])

    expect(detail?.support.bangla).toEqual({
      commonMistakes: ['ভুল সহায়ক ক্রিয়া।'],
      explanations: [{ credit: null, text: richTextParagraphs('সহায়ক ক্রিয়া haben বা sein।') }],
    })
    expect(detail?.examples).toEqual([
      {
        germanSentence: 'Ich bin gereist.',
        support: { bangla: 'গতিবাচক, তাই sein।', english: 'reisen expresses movement.' },
      },
    ])
  })

  test('strips every Bangla surface when review is pending', () => {
    const detail = createService().service.toDetailPage(topic({ review: { banglaReviewed: false } }), [], [])
    const serialized = JSON.stringify(detail)

    expect(detail?.support.bangla).toBeNull()
    expect(detail?.examples[0].support.bangla).toBeNull()
    expect(serialized).not.toContain('সহায়ক')
    expect(serialized).not.toContain('গতিবাচক')
  })

  test('drops examples that are missing German or English text', () => {
    const detail = createService().service.toDetailPage(
      topic({
        examples: [
          { englishExplanation: 'No German.', germanSentence: '  ' },
          { englishExplanation: '  ', germanSentence: 'Kein Englisch.' },
          { englishExplanation: 'Complete.', germanSentence: 'Vollständig.' },
        ],
      } as Partial<GrammarTopic>),
      [],
      [],
    )

    expect(detail?.examples.map((example) => example.germanSentence)).toEqual(['Vollständig.'])
  })

  test('leaves out empty explanations and returns null when none has text', () => {
    const withEmpty = topic({
      english: {
        commonMistakes: [],
        explanations: [
          { explanation: richTextParagraphs('  ') },
          { explanation: richTextParagraphs('Kept.') },
        ],
      },
    } as Partial<GrammarTopic>)
    expect(createService().service.toDetailPage(withEmpty, [], [])?.support.english.explanations).toEqual([
      { credit: null, text: richTextParagraphs('Kept.') },
    ])
    expect(
      createService().service.toDetailPage(
        topic({ english: { commonMistakes: [], explanations: [{ explanation: richTextParagraphs('') }] } } as Partial<GrammarTopic>),
        [],
        [],
      ),
    ).toBeNull()
  })

  test('keeps related words ordered, deduplicated, and published-only', () => {
    const detail = createService().service.toDetailPage(
      topic({ relatedWords: [30, 30, 99] } as Partial<GrammarTopic>),
      [],
      [word()],
    )

    expect(detail?.relatedWords.map((related) => related.slug)).toEqual(['reisen'])
  })
})

describe('GrammarService.toGrammarLink', () => {
  test('exposes only what another page needs to link here', () => {
    expect(createService().service.toGrammarLink(topic())).toEqual({
      cefrLevel: 'A2',
      name: 'Perfekt mit haben und sein',
      slug: 'perfekt-mit-haben-und-sein',
    })
  })

  test('rejects a topic without a usable name or slug', () => {
    expect(createService().service.toGrammarLink(topic({ name: '  ' } as Partial<GrammarTopic>))).toBeNull()
  })
})

describe('GrammarService.getDetailPage', () => {
  test('returns null without loading related data when the slug is unknown', async () => {
    const harness = createService()
    harness.grammarRepository.findPublishedBySlug.mockResolvedValue(null)

    await expect(harness.service.getDetailPage('missing')).resolves.toBeNull()
    expect(harness.wordRepository.findPublishedByIDs).not.toHaveBeenCalled()
  })

  test('requests only the related words and prerequisites the topic names', async () => {
    const harness = createService({ words: [word()] })
    harness.grammarRepository.findPublishedBySlug.mockResolvedValue(
      topic({ prerequisites: [3, 2, 3], relatedWords: [30, 30] } as Partial<GrammarTopic>),
    )

    const detail = await harness.service.getDetailPage('perfekt-mit-haben-und-sein')

    expect(harness.wordRepository.findPublishedByIDs).toHaveBeenCalledWith([30])
    expect(harness.grammarRepository.findPublishedByIDs).toHaveBeenCalledWith([3, 2])
    expect(detail?.prerequisites.map((prerequisite) => prerequisite.slug)).toEqual(['verb-second', 'sein-haben'])
  })
})

describe('GrammarService.getDetailPage: exercises', () => {
  test("offers the topic's published exercises to the player, set by set", async () => {
    const harness = createService({
      exercises: [
        {
          answers: [{ alternatives: [{ alternative: 'keinen' }], answer: 'einen' }],
          exerciseType: 'fill-in',
          grading: 'exact',
          id: 40,
          order: 1,
          prompt: 'Ich habe ___ Hund.',
          set: 'cas_03_01_fib',
        },
      ],
    })

    const detail = await harness.service.getDetailPage('perfekt-mit-haben-und-sein')

    expect(harness.exerciseRepository.findPublishedByTopicID).toHaveBeenCalledWith(topic().id)
    expect(detail?.exerciseSets).toEqual([
      {
        exercises: [expect.objectContaining({ answers: [{ accepted: ['einen', 'keinen'] }], id: 40 })],
        set: 'cas_03_01_fib',
      },
    ])
  })

  test('a topic without exercises offers none', async () => {
    const detail = await createService().service.getDetailPage('perfekt-mit-haben-und-sein')

    expect(detail?.exerciseSets).toEqual([])
  })
})

describe('GrammarService.getBrowsePage', () => {
  test('requests a canonical redirect before querying topics', async () => {
    const harness = createService()

    await expect(harness.service.getBrowsePage({ page: '2', unknown: 'x' })).resolves.toEqual({
      kind: 'redirect',
      query: {},
    })
    expect(harness.grammarRepository.findPublishedForBrowse).not.toHaveBeenCalled()
  })

  test('drops an unknown topic slug and redirects to the canonical URL', async () => {
    const harness = createService()

    await expect(harness.service.getBrowsePage({ topic: 'does-not-exist' })).resolves.toEqual({
      kind: 'redirect',
      query: {},
    })
    expect(harness.grammarRepository.findPublishedForBrowse).not.toHaveBeenCalled()
  })

  test('resolves a known topic slug to its ID before querying', async () => {
    const harness = createService()

    await harness.service.getBrowsePage({ level: 'A2', topic: 'grammatik' })

    expect(harness.grammarRepository.findPublishedForBrowse).toHaveBeenCalledWith({
      cefrLevel: 'A2',
      topicId: 5,
    })
  })

  test('lists every matching topic in learning order with its prerequisites, on one page', async () => {
    const result = await createService().service.getBrowsePage({})

    expect(result.kind).toBe('page')
    if (result.kind !== 'page') return
    expect(result.page.count).toBe(3)
    expect(result.page.options.levels).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
    expect(result.page.options.topics).toEqual([{ name: 'Grammatik', slug: 'grammatik' }])
    expect(result.page.topics.map((card) => [card.order, card.slug])).toEqual([
      [6, 'sein-haben'],
      [9, 'verb-second'],
      [24, 'perfekt-mit-haben-und-sein'],
    ])
    expect(result.page.topics[2].prerequisites?.map((prerequisite) => prerequisite.slug)).toEqual([
      'sein-haben',
      'verb-second',
    ])
  })
})
