import type { Example, GrammarTopic } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { richTextParagraphs } from '@/lib/payload/fields/rich-text'
import { GrammarService } from '../service'

const nounGender = {
  _status: 'published',
  cefrLevel: 'A1',
  createdAt: '2026-01-01T00:00:00.000Z',
  english: { explanations: [{ explanation: richTextParagraphs('Every noun has a gender.'), id: 'e1' }] },
  englishTitle: 'Noun gender',
  id: 3,
  name: 'Das Genus',
  slug: 'noun-gender',
  summary: 'Every German noun is masculine, feminine or neuter.',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as GrammarTopic

let nextID = 1
function example(overrides: Partial<Example>): Example {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    germanSentence: 'Wer ist das?',
    grammarTopic: 3,
    id: nextID++,
    kind: 'learner-sentence',
    lifecycleStatus: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function serviceFor(examples: Example[]) {
  const exampleRepository = {
    findPublishedByGrammarTopicID: vi.fn(async (topicID: number) =>
      examples.filter((entry) => entry.grammarTopic === topicID),
    ),
  }
  const service = new GrammarService(
    {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn(async (slug: string) => (slug === nounGender.slug ? nounGender : null)),
      findPublishedForBrowse: vi.fn(),
      findPublishedTitles: vi.fn().mockResolvedValue([]),
    },
    { findForBrowse: vi.fn().mockResolvedValue([]) },
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    { toRelatedWord: vi.fn() },
    { findPublishedByGrammarTopicID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByTopicID: vi.fn().mockResolvedValue([]) },
    exampleRepository,
  )
  return { exampleRepository, service }
}

describe('grammar topic page: examples', () => {
  test("shows the topic's example sentences in Wörter's order, with translation and recording", async () => {
    const { exampleRepository, service } = serviceFor([
      example({ english: { translation: 'Did you know the Jackson family?' }, germanSentence: 'Hast du die Familie Jackson gekannt?', order: 1 }),
      example({
        english: { translation: "Who's that girl?" },
        germanSentence: ' Wer ist das Mädchen da? ',
        order: 0,
        recordingAttributionUrl: 'https://tatoeba.org/en/user/profile/gretelen',
        recordingLicense: 'CC BY-NC 4.0',
        recordingSpeaker: 'gretelen',
        recordingUrl: 'https://tatoeba.org/audio/download/68679',
      }),
      example({ english: { translation: '  ' }, germanSentence: 'Bist du nicht die Freundin von Tom?', order: 2 }),
      example({ germanSentence: '  ', order: 3 }),
    ])

    const page = await service.getDetailPage('noun-gender')

    expect(exampleRepository.findPublishedByGrammarTopicID).toHaveBeenCalledWith(3)
    expect(page?.grammarExamples).toEqual([
      {
        englishTranslation: "Who's that girl?",
        germanSentence: 'Wer ist das Mädchen da?',
        id: 2,
        // Its license requires the credit wherever the recording plays (#54).
        recordingCredit: {
          license: 'CC BY-NC 4.0',
          licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
          speaker: 'gretelen',
          speakerUrl: 'https://tatoeba.org/en/user/profile/gretelen',
        },
        recordingUrl: 'https://tatoeba.org/audio/download/68679',
        // Stored before token links (#24): the plain sentence.
        segments: [{ text: 'Wer ist das Mädchen da?' }],
      },
      {
        englishTranslation: 'Did you know the Jackson family?',
        germanSentence: 'Hast du die Familie Jackson gekannt?',
        id: 1,
        recordingCredit: null,
        recordingUrl: null,
        segments: [{ text: 'Hast du die Familie Jackson gekannt?' }],
      },
      {
        englishTranslation: null,
        germanSentence: 'Bist du nicht die Freundin von Tom?',
        id: 3,
        recordingCredit: null,
        recordingUrl: null,
        segments: [{ text: 'Bist du nicht die Freundin von Tom?' }],
      },
    ])
  })

  test('a topic without examples shows none', async () => {
    const page = await serviceFor([]).service.getDetailPage('noun-gender')

    expect(page?.grammarExamples).toEqual([])
  })
})

describe('grammar topic page: examples in Bangla (#43)', () => {
  test('carries an example’s reviewed Bangla, and no unreviewed one', async () => {
    const bangla = { translation: 'কে ওটা?' }
    const { service } = serviceFor([
      example({ bangla, order: 0, review: { banglaReviewed: true } }),
      example({ bangla, order: 1, review: { banglaReviewed: false } }),
    ])

    const page = await service.getDetailPage('noun-gender')

    expect(page?.grammarExamples.map((entry) => entry.banglaTranslation)).toEqual(['কে ওটা?', undefined])
  })
})

