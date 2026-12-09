import type { Example, GrammarTopic, Word } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { WordService } from './service'

const sehen: Word = {
  cefrLevel: 'A1',
  createdAt: '2026-01-01T00:00:00.000Z',
  headword: 'sehen',
  id: 60,
  importKey: 'sehen|verb',
  lemma: 'sehen',
  lifecycleStatus: 'active',
  slug: 'sehen',
  updatedAt: '2026-01-01T00:00:00.000Z',
  wordType: 'verb',
}

/** A grammar topic as the example repository populates it: its slug and titles only. */
function topic(id: number, slug: string, englishTitle: string, name: string): GrammarTopic {
  return { englishTitle, id, name, slug } as GrammarTopic
}

const nounGender = topic(1, 'noun-gender', 'Noun gender', 'Das Genus')
const accusative = topic(14, 'accusative', 'The accusative case', 'Der Akkusativ')

let nextID = 1
function example(overrides: Partial<Example>): Example {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    germanSentence: 'Ich sehe.',
    id: nextID++,
    kind: 'learner-sentence',
    lifecycleStatus: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z',
    word: 60,
    ...overrides,
  }
}

function serviceFor(examples: Example[]) {
  return new WordService(
    {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn(async (slug: string) => (slug === sehen.slug ? sehen : null)),
      findPublishedPage: vi.fn(),
    },
    { findForBrowse: vi.fn().mockResolvedValue([]) },
    { findPublishedByRelatedWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByKeyWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    { findLinkedWords: vi.fn().mockResolvedValue([]) },
    { findPublishedByWordID: vi.fn(async () => examples) },
  )
}

describe('word page: grammar in this sentence', () => {
  test('each example lists the grammar topics in it, in learning order, as links to the topic pages', async () => {
    const page = await serviceFor([
      example({ germanSentence: 'Ich sehe den Hund.', grammarTopics: [nounGender, accusative], order: 0 }),
      example({ germanSentence: 'Ich sehe.', grammarTopics: [], order: 1 }),
      example({ germanSentence: 'Sie sieht.', order: 2 }),
    ]).getDetailPage('sehen')

    expect(page?.examples.map((entry) => [entry.germanSentence, entry.grammarTopics])).toEqual([
      [
        'Ich sehe den Hund.',
        [
          { slug: 'noun-gender', title: 'Noun gender' },
          { slug: 'accusative', title: 'The accusative case' },
        ],
      ],
      ['Ich sehe.', []],
      ['Sie sieht.', []],
    ])
  })

  test('a news sentence lists its grammar topics too', async () => {
    const page = await serviceFor([
      example({
        germanSentence: 'Man sieht den Unterschied.',
        grammarTopics: [accusative],
        kind: 'news-sentence',
        news: { articleUrl: 'https://www.zeit.de/1', date: '2024-06-20T12:00:00.000Z' },
      }),
    ]).getDetailPage('sehen')

    expect(page?.newsSentences[0]?.grammarTopics).toEqual([{ slug: 'accusative', title: 'The accusative case' }])
  })

  test('a topic the learner cannot read (a draft or archived topic, left as an id) or without a slug is left out', async () => {
    const page = await serviceFor([
      example({
        germanSentence: 'Ich sehe den Hund.',
        grammarTopics: [99, accusative, topic(7, '  ', 'Untitled', 'Ohne')],
      }),
    ]).getDetailPage('sehen')

    expect(page?.examples[0]?.grammarTopics).toEqual([{ slug: 'accusative', title: 'The accusative case' }])
  })
})
