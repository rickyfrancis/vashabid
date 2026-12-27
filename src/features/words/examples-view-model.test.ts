import type { Example, Word } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { WordService } from './service'

function word(overrides: Partial<Word> = {}): Word {
  return {
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'go' }, { meaning: 'walk' }] },
    headword: 'gehen',
    id: 34,
    importKey: 'gehen|verb',
    lemma: 'gehen',
    lifecycleStatus: 'active',
    meanings: [
      { definitionGerman: 'sich zu Fuß fortbewegen', id: 'm1', meaningId: 'aaaaaaaaaaaaaaa1' },
      { definitionGerman: 'funktionieren', id: 'm2', meaningId: 'aaaaaaaaaaaaaaa2' },
    ],
    slug: 'gehen',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'verb',
    ...overrides,
  }
}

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

// gehen's examples, out of Wörter's order, as the repository may return them.
const gehenExamples: Example[] = [
  example({
    english: { translation: "The coffee dispenser doesn't work." },
    germanSentence: 'Der Kaffeeautomat geht nicht.',
    kind: 'dictionary-example',
    meaningId: 'aaaaaaaaaaaaaaa2',
    order: 7,
  }),
  example({
    germanSentence: 'Warum ist das so, und wie geht das?',
    kind: 'news-sentence',
    news: { articleUrl: 'https://www.derstandard.at/story/3000000225044', date: '2024-06-20T12:00:00.000Z' },
    order: 14,
  }),
  example({
    english: { translation: "I'm not going." },
    germanSentence: 'Ich gehe nicht.',
    meaningId: 'aaaaaaaaaaaaaaa1',
    order: 0,
    recordingAttributionUrl: 'https://tatoeba.org/eng/user/profile/MisterTrouser',
    recordingLicense: 'CC BY 4.0',
    recordingSpeaker: 'MisterTrouser',
    recordingUrl: 'https://tatoeba.org/audio/download/745993',
  }),
  example({
    english: { translation: "I'm going home." },
    germanSentence: 'Ich geh nach Hause.',
    kind: 'film-tv-line',
    meaningId: 'gone000000000000',
    order: 9,
  }),
  example({ germanSentence: '   ', order: 10 }),
]

const idOf = (germanSentence: string) => gehenExamples.find((entry) => entry.germanSentence.trim() === germanSentence)?.id

/** An in-memory example repository: the published, active examples of a word. */
function exampleRepository(examples: Example[]) {
  return {
    findPublishedByWordID: vi.fn(async (wordID: number) =>
      examples.filter(
        (entry) =>
          entry.word === wordID && entry._status === 'published' && entry.lifecycleStatus === 'active',
      ),
    ),
  }
}

function serviceFor(detail: Word, examples: Example[]) {
  const examplesRepository = exampleRepository(examples)
  const service = new WordService(
    {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn(async (slug: string) => (slug === detail.slug ? detail : null)),
      findPublishedPage: vi.fn(),
    },
    { findForBrowse: vi.fn().mockResolvedValue([]) },
    { findPublishedByRelatedWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByKeyWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    { findLinkedWords: vi.fn().mockResolvedValue([]) },
    examplesRepository,
  )
  return { examplesRepository, service }
}

describe('word page: examples', () => {
  test("shows the word's examples in Wörter's order with translation, recording, kind and meaning", async () => {
    const { examplesRepository, service } = serviceFor(word(), gehenExamples)

    const page = await service.getDetailPage('gehen')

    expect(examplesRepository.findPublishedByWordID).toHaveBeenCalledWith(34, { bangla: false })
    expect(page?.examples).toEqual([
      {
        englishTranslation: "I'm not going.",
        germanSentence: 'Ich gehe nicht.',
        grammarTopics: [],
        id: idOf('Ich gehe nicht.'),
        kind: 'learner-sentence',
        meaningNumber: 1,
        // Its license requires the credit wherever the recording plays (#54).
        recordingCredit: {
          license: 'CC BY 4.0',
          licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
          speaker: 'MisterTrouser',
          speakerUrl: 'https://tatoeba.org/eng/user/profile/MisterTrouser',
        },
        recordingUrl: 'https://tatoeba.org/audio/download/745993',
        // Imported before token links: the plain sentence.
        segments: [{ text: 'Ich gehe nicht.' }],
      },
      {
        englishTranslation: "The coffee dispenser doesn't work.",
        germanSentence: 'Der Kaffeeautomat geht nicht.',
        grammarTopics: [],
        id: idOf('Der Kaffeeautomat geht nicht.'),
        kind: 'dictionary-example',
        meaningNumber: 2,
        recordingCredit: null,
        recordingUrl: null,
        segments: [{ text: 'Der Kaffeeautomat geht nicht.' }],
      },
      {
        // Its meaning id names no meaning of the word (an editor removed it): shown without one.
        englishTranslation: "I'm going home.",
        germanSentence: 'Ich geh nach Hause.',
        grammarTopics: [],
        id: idOf('Ich geh nach Hause.'),
        kind: 'film-tv-line',
        meaningNumber: null,
        recordingCredit: null,
        recordingUrl: null,
        segments: [{ text: 'Ich geh nach Hause.' }],
      },
    ])
  })

  test('news sentences come apart, with their article link and date', async () => {
    const { service } = serviceFor(word(), gehenExamples)

    const page = await service.getDetailPage('gehen')

    expect(page?.newsSentences).toEqual([
      {
        articleUrl: 'https://www.derstandard.at/story/3000000225044',
        date: '2024-06-20',
        englishTranslation: null,
        germanSentence: 'Warum ist das so, und wie geht das?',
        grammarTopics: [],
        id: idOf('Warum ist das so, und wie geht das?'),
        recordingCredit: null,
        recordingUrl: null,
        segments: [{ text: 'Warum ist das so, und wie geht das?' }],
        source: 'derstandard.at',
      },
    ])
  })

  test('a news sentence keeps its recording link and its credit', async () => {
    const recorded = example({
      germanSentence: 'Die Bahn geht wieder.',
      kind: 'news-sentence',
      news: { articleUrl: 'https://www.zeit.de/news/1', date: '2024-06-21T12:00:00.000Z' },
      order: 3,
      recordingAttributionUrl: 'https://tatoeba.org/en/user/profile/gretelen',
      recordingLicense: 'CC BY-NC 4.0',
      recordingSpeaker: 'gretelen',
      recordingUrl: ' https://example.org/audio/7.mp3 ',
    })
    const { service } = serviceFor(word(), [recorded])

    const page = await service.getDetailPage('gehen')

    expect(page?.newsSentences[0]).toMatchObject({
      recordingCredit: {
        license: 'CC BY-NC 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
        speaker: 'gretelen',
        speakerUrl: 'https://tatoeba.org/en/user/profile/gretelen',
      },
      recordingUrl: 'https://example.org/audio/7.mp3',
    })
  })

  test('an unknown license has no link, nor has a speaker whose link is not https; nothing known, no credit', async () => {
    const recorded = (credit: Partial<Example>) =>
      example({ germanSentence: 'Es geht.', kind: 'learner-sentence', order: 4, recordingUrl: 'https://example.org/8.mp3', ...credit })
    const creditOf = async (credit: Partial<Example>) =>
      (await serviceFor(word(), [recorded(credit)]).service.getDetailPage('gehen'))?.examples[0]?.recordingCredit

    expect(
      await creditOf({
        recordingAttributionUrl: 'javascript:alert(1)',
        recordingLicense: ' All rights reserved ',
        recordingSpeaker: ' Yeti ',
      }),
    ).toEqual({ license: 'All rights reserved', licenseUrl: null, speaker: 'Yeti', speakerUrl: null })
    expect(await creditOf({})).toBeNull()
    expect(await creditOf({ recordingLicense: 'CC BY 4.0', recordingSpeaker: 'Yeti', recordingUrl: null })).toBeNull()
  })

  test('numbers meanings as the meanings section does, which leaves out empty meanings', async () => {
    const withEmptyMeaning = word({
      meanings: [
        { definitionGerman: '  ', englishTerms: [], id: 'm0', meaningId: 'aaaaaaaaaaaaaaa0' },
        { definitionGerman: 'sich zu Fuß fortbewegen', id: 'm1', meaningId: 'aaaaaaaaaaaaaaa1' },
        { englishTerms: [{ term: 'work' }], id: 'm2', meaningId: 'aaaaaaaaaaaaaaa2' },
      ],
    })
    const { service } = serviceFor(withEmptyMeaning, [
      example({ germanSentence: 'Ich gehe.', meaningId: 'aaaaaaaaaaaaaaa1', order: 0 }),
      example({ germanSentence: 'Es geht.', meaningId: 'aaaaaaaaaaaaaaa2', order: 1 }),
      example({ germanSentence: 'Na ja.', meaningId: 'aaaaaaaaaaaaaaa0', order: 2 }),
    ])

    const page = await service.getDetailPage('gehen')

    expect(page?.meanings.map((meaning) => meaning.meaningId)).toEqual(['aaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaa2'])
    expect(page?.examples.map((entry) => entry.meaningNumber)).toEqual([1, 2, null])
  })

  test('a word without examples has neither section', async () => {
    const { service } = serviceFor(word(), [])

    const page = await service.getDetailPage('gehen')

    expect(page?.examples).toEqual([])
    expect(page?.newsSentences).toEqual([])
  })

  describe('with "hide vulgar and offensive words"', () => {
    const vulgarMeaning = word({
      meanings: [
        { definitionGerman: 'sich zu Fuß fortbewegen', id: 'm1', meaningId: 'aaaaaaaaaaaaaaa1' },
        { definitionGerman: 'koten', id: 'm2', meaningId: 'aaaaaaaaaaaaaaa2', usageLabels: ['vulgar'] },
      ],
    })
    const hide = { hideVulgarAndOffensiveWords: true }

    test('hides the examples and news sentences of a word that is vulgar or offensive in any meaning', async () => {
      const { service } = serviceFor(vulgarMeaning, gehenExamples)

      const page = await service.getDetailPage('gehen', hide)

      expect(page?.examples).toEqual([])
      expect(page?.newsSentences).toEqual([])
      expect(page?.hiddenExamples).toBe(4)
    })

    test('hides them for an offensive word too', async () => {
      const { service } = serviceFor(word({ usageLabels: ['offensive'] }), gehenExamples)

      expect((await service.getDetailPage('gehen', hide))?.examples).toEqual([])
    })

    test('shows them with the option off, and for a word without those labels', async () => {
      const off = serviceFor(vulgarMeaning, gehenExamples).service
      const neutral = serviceFor(word({ usageLabels: ['colloquial'] }), gehenExamples).service

      expect((await off.getDetailPage('gehen'))?.examples).toHaveLength(3)
      expect((await off.getDetailPage('gehen'))?.hiddenExamples).toBe(0)
      expect((await neutral.getDetailPage('gehen', hide))?.examples).toHaveLength(3)
      expect((await neutral.getDetailPage('gehen', hide))?.newsSentences).toHaveLength(1)
    })
  })
})

describe('word page: examples in Bangla (#43)', () => {
  const withBangla = (banglaReviewed: boolean) =>
    serviceFor(word(), [
      example({ bangla: { translation: 'আমি যাই।' }, english: { translation: 'I go.' }, review: { banglaReviewed } }),
      example({ bangla: { translation: 'খবর' }, germanSentence: 'Es geht.', kind: 'news-sentence', review: { banglaReviewed } }),
    ]).service

  test('shows the reviewed Bangla of an example and a news sentence', async () => {
    const page = await withBangla(true).getDetailPage('gehen', undefined, null, { bangla: true })

    expect(page?.examples[0]).toMatchObject({ banglaTranslation: 'আমি যাই।', englishTranslation: 'I go.' })
    expect(page?.newsSentences[0]).toMatchObject({ banglaTranslation: 'খবর' })
  })

  test('leaves unreviewed Bangla out', async () => {
    const page = await withBangla(false).getDetailPage('gehen', undefined, null, { bangla: true })

    expect(JSON.stringify(page)).not.toMatch(/[ঀ-৿]/)
  })
})
