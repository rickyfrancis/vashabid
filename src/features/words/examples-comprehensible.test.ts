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

const linkedWords: SentenceWord[] = [
  { headword: 'ich', id: 3, linkable: true, slug: 'ich' },
  { headword: 'gehen', id: 34, linkable: true, slug: 'gehen' },
  { headword: 'nach', id: 60, linkable: true, slug: 'nach' },
  { headword: 'das Haus', id: 120, linkable: true, slug: 'das-haus' },
  { headword: 'heute', id: 200, linkable: true, slug: 'heute' },
  { headword: 'der Scheiß', id: 7000, linkable: true, meanings: [{ usageLabels: ['vulgar'] }], slug: 'der-scheiss' },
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

// Two unknown words for a learner who knows ich (3) and nach (60): heute and Haus.
const today = example({
  germanSentence: 'Heute gehe ich nach Hause.',
  order: 0,
  tokenLinks: [
    { end: 5, start: 0, word: 200 },
    { end: 10, start: 6, word: 34 },
    { end: 14, start: 11, word: 3 },
    { end: 19, start: 15, word: 60 },
    { end: 25, start: 20, word: 120 },
  ],
})
// One unknown word the list lacks: Tom.
const tom = example({
  germanSentence: 'Tom geht nach Hause.',
  order: 1,
  tokenLinks: [
    { end: 3, start: 0, word: null },
    { end: 8, start: 4, word: 34 },
    { end: 13, start: 9, word: 60 },
    { end: 19, start: 14, word: 120 },
  ],
})
// Comprehensible: only gehen and ich.
const short = example({
  germanSentence: 'Ich gehe.',
  order: 2,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 8, start: 4, word: 34 },
  ],
})
const vulgar = example({
  germanSentence: 'Scheiß, ich gehe.',
  order: 3,
  tokenLinks: [
    { end: 6, start: 0, word: 7000 },
    { end: 11, start: 8, word: 3 },
    { end: 16, start: 12, word: 34 },
  ],
})
// News: one comprehensible with links, one imported before token links.
const newsUnknown = example({
  germanSentence: 'Heute geht nichts.',
  kind: 'news-sentence',
  order: 4,
  tokenLinks: [
    { end: 5, start: 0, word: 200 },
    { end: 10, start: 6, word: 34 },
    { end: 17, start: 11, word: null },
  ],
})
const newsUnlinked = example({ germanSentence: 'Es geht.', kind: 'news-sentence', order: 5 })
const newsKnown = example({
  germanSentence: 'Ich gehe.',
  kind: 'news-sentence',
  order: 6,
  tokenLinks: [
    { end: 3, start: 0, word: 3 },
    { end: 8, start: 4, word: 34 },
  ],
})

function service(examples: Example[]) {
  return new WordService(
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
    { findByIDs: vi.fn(async (ids: number[]) => linkedWords.filter((word) => ids.includes(word.id))) },
  )
}

const known = new Set([3, 60])
const all = [today, tom, short, vulgar, newsUnknown, newsUnlinked, newsKnown]

describe('word page with comprehensible input on', () => {
  test('lists comprehensible examples first, then by unknown words, ties in Wörter’s order', async () => {
    const page = await service(all).getDetailPage('gehen', { hideVulgarAndOffensiveWords: false }, known)

    expect(page?.examples.map((entry) => [entry.germanSentence, entry.comprehension])).toEqual([
      ['Ich gehe.', { comprehensible: true, unknownWords: 0 }],
      ['Scheiß, ich gehe.', { comprehensible: false, unknownWords: 1 }],
      ['Heute gehe ich nach Hause.', { comprehensible: false, unknownWords: 2 }],
      ['Tom geht nach Hause.', { comprehensible: false, unknownWords: 2 }],
    ])
  })

  test('marks the page’s word as the new word and every unknown word, linked or not', async () => {
    const page = await service([today, tom]).getDetailPage('gehen', { hideVulgarAndOffensiveWords: false }, known)

    expect(page?.examples[0].segments).toEqual([
      { headword: 'heute', mark: 'unknown', slug: 'heute', text: 'Heute' },
      { text: ' ' },
      { current: true, mark: 'new-word', text: 'gehe' },
      { text: ' ' },
      { headword: 'ich', slug: 'ich', text: 'ich' },
      { text: ' ' },
      { headword: 'nach', slug: 'nach', text: 'nach' },
      { text: ' ' },
      { headword: 'das Haus', mark: 'unknown', slug: 'das-haus', text: 'Hause' },
      { text: '.' },
    ])
    expect(page?.examples[1].segments).toEqual([
      { mark: 'unknown', text: 'Tom' },
      { text: ' ' },
      { current: true, mark: 'new-word', text: 'geht' },
      { text: ' ' },
      { headword: 'nach', slug: 'nach', text: 'nach' },
      { text: ' ' },
      { headword: 'das Haus', mark: 'unknown', slug: 'das-haus', text: 'Hause' },
      { text: '.' },
    ])
  })

  test('hidden examples stay hidden', async () => {
    const page = await service(all).getDetailPage('gehen', { hideVulgarAndOffensiveWords: true }, known)

    expect(page?.examples.map((entry) => entry.germanSentence)).not.toContain('Scheiß, ich gehe.')
    expect(page?.hiddenExamples).toBe(1)
  })

  test('news sentences are sorted and marked too; one without token links keeps its place, unmarked', async () => {
    const page = await service(all).getDetailPage('gehen', { hideVulgarAndOffensiveWords: false }, known)

    expect(page?.newsSentences.map((entry) => [entry.germanSentence, entry.comprehension ?? null])).toEqual([
      ['Ich gehe.', { comprehensible: true, unknownWords: 0 }],
      ['Es geht.', null],
      ['Heute geht nichts.', { comprehensible: false, unknownWords: 2 }],
    ])
    expect(page?.newsSentences[1].segments).toEqual([{ text: 'Es geht.' }])
  })
})

describe('word page with comprehensible input off', () => {
  test('examples in Wörter’s order, without marks or judgements', async () => {
    const page = await service(all).getDetailPage('gehen', { hideVulgarAndOffensiveWords: false })

    expect(page?.examples.map((entry) => entry.germanSentence)).toEqual([
      'Heute gehe ich nach Hause.',
      'Tom geht nach Hause.',
      'Ich gehe.',
      'Scheiß, ich gehe.',
    ])
    for (const entry of [...(page?.examples ?? []), ...(page?.newsSentences ?? [])]) {
      expect(entry).not.toHaveProperty('comprehension')
      for (const segment of entry.segments) expect(segment).not.toHaveProperty('mark')
    }
  })
})
