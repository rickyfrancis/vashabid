import type { Example, Word } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { WordService } from './service'
import type { SentenceWord } from './sentence-word-repository'

const gehen: Word = {
  cefrLevel: 'A1',
  createdAt: '2026-01-01T00:00:00.000Z',
  headword: 'gehen',
  id: 34,
  lemma: 'gehen',
  lifecycleStatus: 'active',
  slug: 'gehen',
  updatedAt: '2026-01-01T00:00:00.000Z',
  wordType: 'verb',
}

/** The words the sentences link to, as the repository reads them. */
const linkedWords: SentenceWord[] = [
  { headword: 'ich', id: 3, linkable: true, slug: 'ich' },
  { headword: 'gehen', id: 34, linkable: true, slug: 'gehen' },
  { headword: 'nach', id: 60, linkable: true, slug: 'nach' },
  { headword: 'das Haus', id: 120, linkable: true, slug: 'das-haus' },
  { headword: 'der Scheiß', id: 7000, linkable: true, meanings: [{ usageLabels: ['vulgar'] }], slug: 'der-scheiss' },
  { headword: 'der Idiot', id: 7001, linkable: true, slug: 'der-idiot', usageLabels: ['offensive'] },
  // Archived since the sentence was linked: still read for its labels, no longer a link.
  { headword: 'der Mist', id: 7002, linkable: false, slug: 'der-mist', usageLabels: ['vulgar'] },
]

let nextID = 1
function example(overrides: Partial<Example>): Example {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    germanSentence: 'Ich gehe.',
    id: nextID++,
    kind: 'learner-sentence',
    lifecycleStatus: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z',
    word: 34,
    ...overrides,
  }
}

const homeward = example({
  germanSentence: 'Ich ging nach Hause.',
  order: 0,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 8, start: 4, word: 34 },
    { end: 13, start: 9, word: 60 },
    { end: 19, start: 14, word: 120 },
  ],
})
const withVulgarWord = example({
  germanSentence: 'So ein Scheiß, ich gehe.',
  order: 1,
  tokenLinks: [
    { end: 2, start: 0, word: null },
    { end: 6, start: 3, word: null },
    { end: 13, start: 7, word: 7000 },
    { end: 18, start: 15, word: 3 },
    { end: 23, start: 19, word: 34 },
  ],
})
const newsWithOffensiveWord = example({
  germanSentence: 'Der Idiot geht.',
  kind: 'news-sentence',
  order: 2,
  tokenLinks: [
    { end: 3, start: 0, word: null },
    { end: 9, start: 4, word: 7001 },
    { end: 14, start: 10, word: 34 },
  ],
})
// Linked to a word since deleted: not returned by the repository.
const withArchivedWord = example({
  germanSentence: 'Ich gehe heim.',
  order: 3,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 8, start: 4, word: 34 },
    { end: 13, start: 9, word: 9999 },
  ],
})
// Imported before token links: the plain sentence.
const unlinked = example({ germanSentence: 'Geh!', order: 4 })

function serviceFor(examples: Example[]) {
  const sentenceWords = {
    findByIDs: vi.fn(async (ids: number[]) => linkedWords.filter((word) => ids.includes(word.id))),
  }
  const service = new WordService(
    {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn(async (slug: string) => (slug === 'gehen' ? gehen : null)),
      findPublishedPage: vi.fn(),
    },
    { findForBrowse: vi.fn().mockResolvedValue([]) },
    { findPublishedByRelatedWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByKeyWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    { findLinkedWords: vi.fn().mockResolvedValue([]) },
    { findPublishedByWordID: vi.fn(async () => examples) },
    sentenceWords,
  )
  return { sentenceWords, service }
}

describe('word page: token links in examples', () => {
  test("each word of an example links to its word page; the page's own word and unlinked words are plain text", async () => {
    const { sentenceWords, service } = serviceFor([homeward, withArchivedWord, unlinked])

    const page = await service.getDetailPage('gehen')

    expect(page?.examples.map((entry) => entry.segments)).toEqual([
      [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { current: true, text: 'ging' },
        { text: ' ' },
        { headword: 'nach', slug: 'nach', text: 'nach' },
        { text: ' ' },
        { headword: 'das Haus', slug: 'das-haus', text: 'Hause' },
        { text: '.' },
      ],
      [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { current: true, text: 'gehe' },
        { text: ' heim.' },
      ],
      [{ text: 'Geh!' }],
    ])
    // One read for every word the page's sentences link to.
    expect(sentenceWords.findByIDs).toHaveBeenCalledTimes(1)
    expect(sentenceWords.findByIDs.mock.calls[0][0].sort((a, b) => a - b)).toEqual([3, 34, 60, 120, 9999])
  })

  test('news sentences are linked too', async () => {
    const { service } = serviceFor([newsWithOffensiveWord])

    const page = await service.getDetailPage('gehen')

    expect(page?.newsSentences[0].segments).toEqual([
      { text: 'Der ' },
      { headword: 'der Idiot', slug: 'der-idiot', text: 'Idiot' },
      { text: ' ' },
      { current: true, text: 'geht' },
      { text: '.' },
    ])
  })

  describe('"hide vulgar and offensive words"', () => {
    const examples = [homeward, withVulgarWord, newsWithOffensiveWord]

    test('hides every sentence that contains a vulgar or offensive word, and counts them', async () => {
      const page = await serviceFor(examples).service.getDetailPage('gehen', { hideVulgarAndOffensiveWords: true })

      expect(page?.examples.map((entry) => entry.germanSentence)).toEqual(['Ich ging nach Hause.'])
      expect(page?.newsSentences).toEqual([])
      expect(page?.hiddenExamples).toBe(2)
    })

    test('a sentence with an archived vulgar word stays hidden; with the option off its word is plain text', async () => {
      const withArchivedVulgarWord = example({
        germanSentence: 'Mist, ich gehe.',
        order: 5,
        tokenLinks: [
          { end: 4, start: 0, word: 7002 },
          { end: 9, start: 6, word: 3 },
          { end: 14, start: 10, word: 34 },
        ],
      })

      const hidden = await serviceFor([homeward, withArchivedVulgarWord]).service.getDetailPage('gehen', {
        hideVulgarAndOffensiveWords: true,
      })
      expect(hidden?.examples.map((entry) => entry.germanSentence)).toEqual(['Ich ging nach Hause.'])
      expect(hidden?.hiddenExamples).toBe(1)

      const shown = await serviceFor([homeward, withArchivedVulgarWord]).service.getDetailPage('gehen', {
        hideVulgarAndOffensiveWords: false,
      })
      expect(shown?.examples[1].segments).toEqual([
        { text: 'Mist, ' },
        { headword: 'ich', slug: 'ich', text: 'ich' },
        { text: ' ' },
        { current: true, text: 'gehe' },
        { text: '.' },
      ])
    })

    test('shows them again with the option off', async () => {
      const page = await serviceFor(examples).service.getDetailPage('gehen', { hideVulgarAndOffensiveWords: false })

      expect(page?.examples.map((entry) => entry.germanSentence)).toEqual([
        'Ich ging nach Hause.',
        'So ein Scheiß, ich gehe.',
      ])
      expect(page?.newsSentences.map((entry) => entry.germanSentence)).toEqual(['Der Idiot geht.'])
      expect(page?.hiddenExamples).toBe(0)
    })
  })
})
