import { describe, expect, test, vi } from 'vitest'

import { richTextParagraphs } from '@/lib/payload/fields'
import { createGrammarDetailMetadata } from './metadata'
import type { GrammarDetailPageViewModel } from './types'

const topic = (
  overrides: Partial<GrammarDetailPageViewModel> = {},
): GrammarDetailPageViewModel => ({
  category: null,
  cefrLevel: 'A2',
  englishTitle: 'Perfekt with haben',
  examples: [],
  grammarExamples: [],
  hiddenGrammarExamples: 0,
  exerciseSets: [],
  firstBatch: null,
  grammarPath: null,
  links: [],
  name: 'Perfekt mit haben',
  order: 24,
  prerequisites: [],
  relatedWords: [],
  scenarios: [],
  sentenceShare: null,
  slug: 'perfekt-haben',
  summary: 'The Perfekt is haben plus the past participle.',
  support: {
    bangla: {
      commonMistakes: [],
      explanations: [{ credit: null, text: richTextParagraphs('বাংলা ব্যাখ্যা।') }],
    },
    english: {
      commonMistakes: [],
      explanations: [{ credit: null, text: richTextParagraphs('The Perfekt combines haben or sein.') }],
    },
  },
  topics: [],
  ...overrides,
})

const translate = vi.fn(
  (key: string, values: { summary: string; topic: string }) =>
    `${key}:${values.topic}:${values.summary}`,
)

describe('createGrammarDetailMetadata', () => {
  test('names the topic by its English title and describes it by its summary', () => {
    expect(createGrammarDetailMetadata(topic(), 'en', translate)).toEqual({
      description:
        'metadataDescription:Perfekt with haben:The Perfekt is haben plus the past participle.',
      title: 'metadataTitle:Perfekt with haben:The Perfekt is haben plus the past participle.',
    })
  })

  test('prefers approved Bangla for the Bangla locale', () => {
    expect(createGrammarDetailMetadata(topic(), 'bn', translate).title).toContain('বাংলা ব্যাখ্যা।')
  })

  test('falls back to the summary when Bangla is unavailable', () => {
    expect(
      createGrammarDetailMetadata(
        topic({ support: { ...topic().support, bangla: null } }),
        'bn',
        translate,
      ).title,
    ).toContain('The Perfekt is haben plus the past participle.')
  })

  test('clips a long summary on a word boundary', () => {
    const result = createGrammarDetailMetadata(
      topic({ summary: 'lang '.repeat(80).trim() }),
      'en',
      translate,
    )

    expect(result.title).toContain('…')
  })
})
