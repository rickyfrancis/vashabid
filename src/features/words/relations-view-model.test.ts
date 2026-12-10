import type { Word } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { WordService } from './service'

function word(overrides: Partial<Word> = {}): Word {
  return {
    cefrLevel: 'A2',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'fear' }] },
    gender: 'die',
    headword: 'die Angst',
    id: 232,
    importKey: 'Angst|noun',
    lemma: 'Angst',
    lifecycleStatus: 'active',
    slug: 'die-angst',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'noun',
    ...overrides,
  }
}

const example = (germanSentence: string, englishTranslation: null | string = null) => ({
  englishTranslation,
  germanSentence,
  kind: 'learner-sentence' as const,
  link: null,
})

const angst = word({
  collocations: [
    {
      example: example('Ich habe Angst.', 'I am afraid.'),
      grammaticalCase: null,
      id: 'c1',
      partner: 'haben',
      partnerWord: 'haben|verb',
      partnerWordType: 'verb',
      pattern: 'verb-object',
      weak: false,
    },
    {
      example: { ...example('Die Angst wächst.'), kind: 'news-sentence', link: 'https://example.org/artikel' },
      id: 'c2',
      partner: 'wachsen',
      partnerWord: 'wachsen|verb',
      partnerWordType: 'verb',
      pattern: 'verb-adverb',
      weak: false,
    },
    {
      example: example('Sie zitterte vor Angst.', 'She was trembling with fear.'),
      id: 'c3',
      partner: 'zittern',
      partnerWord: null,
      partnerWordType: 'verb',
      pattern: 'verb-prep-noun',
      phrase: 'vor Angst zittern',
      preposition: 'vor',
      weak: false,
    },
    {
      example: example('Sie hat vor nichts Angst.'),
      grammaticalCase: 'dative',
      id: 'c4',
      partner: 'vor',
      partnerWord: 'vor|preposition',
      partnerWordType: 'preposition',
      pattern: 'noun-preposition',
      weak: false,
    },
    // Weak collocations are imported but not shown.
    {
      example: example('Natürlich hatte ich furchtbare Angst.'),
      id: 'c5',
      partner: 'furchtbar',
      partnerWord: 'furchtbar|adjective',
      partnerWordType: 'adjective',
      pattern: 'adjective-noun',
      weak: true,
    },
  ],
  compounds: [
    { compoundWord: 'Angsthase|noun', id: 'k1', lemma: 'Angsthase', position: 'first', wordType: 'noun' },
    { compoundWord: null, id: 'k2', lemma: 'Flugangst', linking: null, position: 'last', wordType: 'noun' },
  ],
  fixedPrepositions: [
    {
      confidence: 'dictionary',
      display: 'die Angst vor + Dat',
      english: 'fear of',
      example: example('Sie hat vor nichts Angst.', 'She is not afraid of anything.'),
      grammaticalCase: 'dative',
      id: 'f1',
      preposition: 'vor',
    },
    {
      confidence: 'co-occurrence',
      display: 'die Angst um + Akk',
      example: { englishTranslation: null, germanSentence: null, kind: null, link: null },
      grammaticalCase: 'accusative',
      id: 'f2',
      preposition: 'um',
    },
  ],
  wordFamily: [
    { distance: 1, id: 'm1', lemma: 'ängstlich', memberWord: 'ängstlich|adjective', relation: 'derived', wordType: 'adjective' },
    { distance: 2, id: 'm2', lemma: 'verängstigen', memberWord: null, relation: 'derived-of-derived', via: 'ängstigen', wordType: 'verb' },
  ],
})

const angsthase = word({
  headword: 'der Angsthase',
  id: 7379,
  importKey: 'Angsthase|noun',
  lemma: 'Angsthase',
  slug: 'der-angsthase',
  wordParts: [
    { form: 'Angst', id: 'p1', kind: 'compound', lemma: 'Angst', partWord: 'Angst|noun', role: 'part', wordType: 'noun' },
    { form: 'hase', id: 'p2', kind: 'compound', lemma: 'Hase', partWord: 'Hase|noun', role: 'part', wordType: 'noun' },
  ],
})

function serviceFor(found: Word, linked: Word[]) {
  const linkedWords = { findLinkedWords: vi.fn().mockResolvedValue(linked) }
  const service = new WordService(
    {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn().mockResolvedValue(found),
      findPublishedPage: vi.fn(),
    },
    { findForBrowse: vi.fn().mockResolvedValue([]) },
    { findPublishedByRelatedWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByKeyWordID: vi.fn().mockResolvedValue([]) } as never,
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    linkedWords,
    { findPublishedByWordID: vi.fn().mockResolvedValue([]) },
  )
  return { linkedWords, service }
}

// Published list words; ängstlich, wachsen, Hase and the others are not (outside the fixture, or archived).
const haben = word({ headword: 'haben', id: 5, importKey: 'haben|verb', lemma: 'haben', slug: 'haben' })
const vor = word({ headword: 'vor', id: 106, importKey: 'vor|preposition', lemma: 'vor', slug: 'vor' })
const angstAsListWord = angst

describe('word page: relations', () => {
  test("shows the fixed prepositions with case, English and the example", async () => {
    const { service } = serviceFor(angst, [haben, vor])

    const page = await service.getDetailPage('die-angst')

    expect(page?.fixedPrepositions).toEqual([
      {
        display: 'die Angst vor + Dat',
        english: 'fear of',
        example: { englishTranslation: 'She is not afraid of anything.', germanSentence: 'Sie hat vor nichts Angst.' },
        grammaticalCase: 'dative',
        preposition: 'vor',
      },
      { display: 'die Angst um + Akk', english: null, example: null, grammaticalCase: 'accusative', preposition: 'um' },
    ])
  })

  test('shows the non-weak collocations with pattern, preposition and case, the example, and the partner linked while it is a published list word', async () => {
    const { linkedWords, service } = serviceFor(angst, [haben, vor])

    const page = await service.getDetailPage('die-angst')

    expect(page?.collocations).toEqual([
      {
        example: { englishTranslation: 'I am afraid.', germanSentence: 'Ich habe Angst.', link: null },
        grammaticalCase: null,
        partner: 'haben',
        pattern: 'verb-object',
        phrase: null,
        preposition: null,
        slug: 'haben',
      },
      {
        example: { englishTranslation: null, germanSentence: 'Die Angst wächst.', link: 'https://example.org/artikel' },
        grammaticalCase: null,
        partner: 'wachsen',
        pattern: 'verb-adverb',
        phrase: null,
        preposition: null,
        slug: null,
      },
      {
        example: { englishTranslation: 'She was trembling with fear.', germanSentence: 'Sie zitterte vor Angst.', link: null },
        grammaticalCase: null,
        partner: 'zittern',
        pattern: 'verb-prep-noun',
        phrase: 'vor Angst zittern',
        preposition: 'vor',
        slug: null,
      },
      {
        example: { englishTranslation: null, germanSentence: 'Sie hat vor nichts Angst.', link: null },
        grammaticalCase: 'dative',
        partner: 'vor',
        pattern: 'noun-preposition',
        phrase: null,
        preposition: null,
        slug: 'vor',
      },
    ])
    // One lookup for every linked word of the page, the weak collocation's partner not among them.
    expect(linkedWords.findLinkedWords).toHaveBeenCalledTimes(1)
    const keys = linkedWords.findLinkedWords.mock.calls[0][0] as string[]
    expect(keys).toEqual(expect.arrayContaining(['haben|verb', 'vor|preposition', 'ängstlich|adjective', 'Angsthase|noun']))
    expect(keys).not.toContain('furchtbar|adjective')
  })

  test('links family members and compounds that are published list words; the others are plain', async () => {
    const aengstlich = word({ headword: 'ängstlich', id: 3897, importKey: 'ängstlich|adjective', lemma: 'ängstlich', slug: 'aengstlich' })
    const hase = word({ ...angsthase, wordParts: [] })
    const { service } = serviceFor(angst, [aengstlich, hase])

    const page = await service.getDetailPage('die-angst')

    expect(page?.wordFamily).toEqual([
      { lemma: 'ängstlich', relation: 'derived', slug: 'aengstlich', via: null, wordType: 'adjective' },
      { lemma: 'verängstigen', relation: 'derived-of-derived', slug: null, via: 'ängstigen', wordType: 'verb' },
    ])
    expect(page?.compounds).toEqual([
      { lemma: 'Angsthase', slug: 'der-angsthase', wordType: 'noun' },
      { lemma: 'Flugangst', slug: null, wordType: 'noun' },
    ])
  })

  test("shows how the word is built, its parts linked while they are published list words", async () => {
    const { service } = serviceFor(angsthase, [angstAsListWord])

    const page = await service.getDetailPage('der-angsthase')

    expect(page?.wordParts).toEqual([
      { form: 'Angst', kind: 'compound', lemma: 'Angst', role: 'part', slug: 'die-angst' },
      { form: 'hase', kind: 'compound', lemma: 'Hase', role: 'part', slug: null },
    ])
  })

  test("a collocation with only Wörter's fixed case shows that case (die Aufnahme in + Akk)", async () => {
    const aufnahme = word({
      collocations: [
        {
          example: example('Die Aufnahme in die Partei wurde abgelehnt.'),
          fixed: 'fixed-prepositions',
          fixedCase: 'accusative',
          grammaticalCase: null,
          id: 'c1',
          partner: 'in',
          partnerWord: null,
          partnerWordType: 'preposition',
          pattern: 'noun-preposition',
          weak: false,
        },
        // A measured case wins over the fixed one.
        {
          example: example('Die Aufnahme bei der Firma war schnell.'),
          fixedCase: 'accusative',
          grammaticalCase: 'dative',
          id: 'c2',
          partner: 'bei',
          partnerWord: null,
          partnerWordType: 'preposition',
          pattern: 'noun-preposition',
          weak: false,
        },
      ],
      headword: 'die Aufnahme',
      id: 1882,
      importKey: 'Aufnahme|noun',
      lemma: 'Aufnahme',
      slug: 'die-aufnahme',
    })
    const { service } = serviceFor(aufnahme, [])

    const page = await service.getDetailPage('die-aufnahme')

    expect(page?.collocations.map((row) => [row.partner, row.grammaticalCase])).toEqual([
      ['in', 'accusative'],
      ['bei', 'dative'],
    ])
  })

  test('a word without relations has none, and needs no lookup', async () => {
    const plain = word({ id: 1, importKey: 'ja|particle', slug: 'ja', wordType: 'particle' })
    const { linkedWords, service } = serviceFor(plain, [])

    const page = await service.getDetailPage('ja')

    expect(page).toMatchObject({ collocations: [], compounds: [], fixedPrepositions: [], wordFamily: [], wordParts: [] })
    expect(linkedWords.findLinkedWords).not.toHaveBeenCalled()
  })
})
