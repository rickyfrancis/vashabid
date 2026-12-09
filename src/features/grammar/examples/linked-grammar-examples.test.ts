import type { Example, GrammarTopic } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import type { SentenceWord } from '@/features/words/sentence-word-repository'
import { richTextParagraphs } from '@/lib/payload/fields/rich-text'
import { GrammarService } from '../service'

const perfekt = {
  _status: 'published',
  cefrLevel: 'A1',
  createdAt: '2026-01-01T00:00:00.000Z',
  english: { explanations: [{ explanation: richTextParagraphs('The Perfekt with sein.'), id: 'e1' }] },
  englishTitle: 'Perfekt with sein',
  id: 3,
  name: 'Perfekt mit sein',
  slug: 'perfekt-sein',
  summary: 'Verbs of motion form the Perfekt with sein.',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as GrammarTopic

/** The words the sentences link to, as the repository reads them. */
const linkedWords: SentenceWord[] = [
  { headword: 'ich', id: 3, linkable: true, slug: 'ich' },
  { headword: 'sein', id: 8, linkable: true, slug: 'sein' },
  { headword: 'gehen', id: 34, linkable: true, slug: 'gehen' },
  { headword: 'der Scheiß', id: 7000, linkable: true, meanings: [{ usageLabels: ['vulgar'] }], slug: 'der-scheiss' },
  { headword: 'der Idiot', id: 7001, linkable: true, slug: 'der-idiot', usageLabels: ['offensive'] },
]

let nextID = 1
function example(overrides: Partial<Example>): Example {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    germanSentence: 'Ich bin gegangen.',
    grammarTopic: 3,
    id: nextID++,
    kind: 'learner-sentence',
    lifecycleStatus: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z',
    word: null,
    ...overrides,
  }
}

const gone = example({
  germanSentence: 'Ich bin gegangen.',
  order: 0,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 7, start: 4, word: 8 },
    { end: 16, start: 8, word: 34 },
  ],
})
const vulgar = example({
  germanSentence: 'Scheiß, ich bin gegangen.',
  order: 1,
  tokenLinks: [
    { end: 6, start: 0, word: 7000 },
    { end: 11, start: 8, word: 3 },
    { end: 15, start: 12, word: 8 },
    { end: 24, start: 16, word: 34 },
  ],
})
const offensive = example({
  germanSentence: 'Der Idiot ist gegangen.',
  order: 2,
  tokenLinks: [
    { end: 3, start: 0, word: null },
    { end: 9, start: 4, word: 7001 },
    { end: 13, start: 10, word: 8 },
    { end: 22, start: 14, word: 34 },
  ],
})

function serviceFor(examples: Example[]) {
  const sentenceWords = {
    findByIDs: vi.fn(async (ids: number[]) => linkedWords.filter((word) => ids.includes(word.id))),
  }
  const service = new GrammarService(
    {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn(async (slug: string) => (slug === perfekt.slug ? perfekt : null)),
      findPublishedForBrowse: vi.fn(),
      findPublishedTitles: vi.fn().mockResolvedValue([]),
    },
    { findForBrowse: vi.fn().mockResolvedValue([]) },
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    { toRelatedWord: vi.fn() },
    { findPublishedByGrammarTopicID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByTopicID: vi.fn().mockResolvedValue([]) },
    { findPublishedByGrammarTopicID: vi.fn(async () => examples) },
    sentenceWords,
  )
  return { sentenceWords, service }
}

describe('grammar topic page: token links in its examples (#24 on #31)', () => {
  test('each word of an example links to its word page, read in one query for the page', async () => {
    const { sentenceWords, service } = serviceFor([gone])

    const page = await service.getDetailPage('perfekt-sein')

    expect(page?.grammarExamples.map((entry) => entry.segments)).toEqual([
      [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { headword: 'sein', slug: 'sein', text: 'bin' },
        { text: ' ' },
        { headword: 'gehen', slug: 'gehen', text: 'gegangen' },
        { text: '.' },
      ],
    ])
    expect(sentenceWords.findByIDs).toHaveBeenCalledTimes(1)
  })

  describe('"hide vulgar and offensive words"', () => {
    test('with the option on, a sentence that contains such a word is hidden, and counted', async () => {
      const page = await serviceFor([gone, vulgar, offensive]).service.getDetailPage('perfekt-sein', {
        hideVulgarAndOffensiveWords: true,
      })

      expect(page?.grammarExamples.map((entry) => entry.germanSentence)).toEqual(['Ich bin gegangen.'])
      expect(page?.hiddenGrammarExamples).toBe(2)
    })

    test('with the option off, every sentence is shown', async () => {
      const page = await serviceFor([gone, vulgar, offensive]).service.getDetailPage('perfekt-sein', {
        hideVulgarAndOffensiveWords: false,
      })

      expect(page?.grammarExamples.map((entry) => entry.germanSentence)).toEqual([
        'Ich bin gegangen.',
        'Scheiß, ich bin gegangen.',
        'Der Idiot ist gegangen.',
      ])
      expect(page?.hiddenGrammarExamples).toBe(0)
    })
  })
})
