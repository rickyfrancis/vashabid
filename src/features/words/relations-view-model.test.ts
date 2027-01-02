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
        pattern: null,
        preposition: 'vor',
      },
      { display: 'die Angst um + Akk', english: null, example: null, grammaticalCase: 'accusative', pattern: null, preposition: 'um' },
    ])
  })

  test.each([
    ['Wiktionary (de): im Einklang mit etwas', 'im Einklang mit etwas'],
    ['seen 3x in Tatoeba, below the corpus bar', null],
    ['case not measured', null],
    [null, null],
  ])("of a fixed preposition's note %s, shows the pattern %s (#273)", async (note, pattern) => {
    const [row] = angst.fixedPrepositions!
    const { service } = serviceFor({ ...angst, fixedPrepositions: [{ ...row, note }] }, [haben, vor])

    expect((await service.getDetailPage('die-angst'))?.fixedPrepositions).toEqual([expect.objectContaining({ pattern })])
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
      { lemma: 'Angsthase', linking: null, position: 'first', slug: 'der-angsthase', wordType: 'noun' },
      { lemma: 'Flugangst', linking: null, position: 'last', slug: null, wordType: 'noun' },
    ])
  })

  test('a compound keeps where the word stands in it and its linking letters, none when blank', async () => {
    const arzt = word({
      compounds: [
        { id: 'k1', lemma: 'Zahnarzt', position: 'last', wordType: 'noun' },
        { id: 'k2', linking: ' es ', lemma: 'Arzttermin', position: 'first', wordType: 'noun' },
        { id: 'k3', linking: '  ', lemma: 'Arztpraxis', wordType: 'noun' },
      ],
      slug: 'der-arzt',
    })
    const { service } = serviceFor(arzt, [])

    const page = await service.getDetailPage('der-arzt')

    expect(page?.compounds.map((row) => [row.lemma, row.position, row.linking])).toEqual([
      ['Zahnarzt', 'last', null],
      ['Arzttermin', 'first', 'es'],
      ['Arztpraxis', null, null],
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

describe('word page: relations with "hide vulgar and offensive words"', () => {
  const linked = (germanSentence: string, words: string[], englishTranslation: null | string = null) => ({
    ...example(germanSentence, englishTranslation),
    words,
  })
  const bewegung = word({
    collocations: [
      {
        example: linked('Setz deinen Arsch in Bewegung!', ['setzen|verb', 'Arsch|noun'], 'Get your ass moving!'),
        id: 'c1',
        partner: 'setzen',
        partnerWord: 'setzen|verb',
        partnerWordType: 'verb',
        pattern: 'verb-prep-noun',
        preposition: 'in',
        weak: false,
      },
      {
        example: linked('Er bringt Bewegung in die Sache.', ['bringen|verb', 'Sache|noun']),
        id: 'c2',
        partner: 'bringen',
        partnerWord: 'bringen|verb',
        partnerWordType: 'verb',
        pattern: 'verb-prep-noun',
        preposition: 'in',
        weak: false,
      },
      // The partner itself is vulgar.
      {
        example: linked('Eine geile Bewegung.', []),
        id: 'c3',
        partner: 'geil',
        partnerWord: 'geil|adjective',
        partnerWordType: 'adjective',
        pattern: 'adjective-noun',
        weak: false,
      },
    ],
    compounds: [
      { compoundWord: 'Handbewegung|noun', id: 'k1', lemma: 'Handbewegung', position: 'last', wordType: 'noun' },
      { compoundWord: 'Arschbewegung|noun', id: 'k2', lemma: 'Arschbewegung', position: 'last', wordType: 'noun' },
    ],
    fixedPrepositions: [
      {
        confidence: 'dictionary',
        display: 'die Bewegung in + Akk',
        example: linked('Kommt endlich Bewegung in deinen Arsch?', ['kommen|verb', 'Arsch|noun']),
        grammaticalCase: 'accusative',
        id: 'f1',
        preposition: 'in',
      },
    ],
    headword: 'die Bewegung',
    id: 1206,
    importKey: 'Bewegung|noun',
    lemma: 'Bewegung',
    slug: 'die-bewegung',
    wordFamily: [
      { distance: 1, id: 'm1', lemma: 'bewegen', memberWord: 'bewegen|verb', relation: 'base', wordType: 'verb' },
      { distance: 1, id: 'm2', lemma: 'Scheißbewegung', memberWord: 'Scheißbewegung|noun', relation: 'derived', wordType: 'noun' },
    ],
    wordParts: [
      { form: 'Be', id: 'p1', kind: 'derivation', lemma: 'be', partWord: null, role: 'prefix', wordType: null },
      { form: 'wegung', id: 'p2', kind: 'derivation', lemma: 'Wegung', partWord: 'Wegung|noun', role: 'part', wordType: 'noun' },
    ],
  })
  const vulgar = new Set(['Arsch|noun', 'geil|adjective', 'Scheißbewegung|noun', 'Arschbewegung|noun', 'Wegung|noun'])

  function hidingService(found: Word) {
    const hiddenWords = {
      findHiddenImportKeys: vi.fn(async (keys: string[]) => keys.filter((key) => vulgar.has(key))),
    }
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
      { findLinkedWords: vi.fn().mockResolvedValue([]) },
      { findPublishedByWordID: vi.fn().mockResolvedValue([]) },
      { findByIDs: vi.fn().mockResolvedValue([]) },
      hiddenWords,
    )
    return { hiddenWords, service }
  }

  test('with the option on, leaves out the relations whose example or related word is vulgar or offensive', async () => {
    const { hiddenWords, service } = hidingService(bewegung)

    const page = await service.getDetailPage('die-bewegung', { hideVulgarAndOffensiveWords: true })

    expect(page?.collocations.map((row) => row.partner)).toEqual(['bringen'])
    // The fixed preposition stays; only its example goes.
    expect(page?.fixedPrepositions).toEqual([
      expect.objectContaining({ display: 'die Bewegung in + Akk', example: null }),
    ])
    expect(page?.wordFamily.map((member) => member.lemma)).toEqual(['bewegen'])
    expect(page?.compounds.map((compound) => compound.lemma)).toEqual(['Handbewegung'])
    expect(page?.wordParts.map((part) => part.form)).toEqual(['Be'])
    // One read for the page: the related words and the words in the examples.
    expect(hiddenWords.findHiddenImportKeys).toHaveBeenCalledTimes(1)
    expect(hiddenWords.findHiddenImportKeys.mock.calls[0][0]).toEqual(
      expect.arrayContaining(['Arsch|noun', 'geil|adjective', 'Scheißbewegung|noun', 'Arschbewegung|noun', 'Wegung|noun', 'Sache|noun']),
    )
  })

  test('with the option off, shows every relation and reads no labels', async () => {
    const { hiddenWords, service } = hidingService(bewegung)

    const page = await service.getDetailPage('die-bewegung', { hideVulgarAndOffensiveWords: false })

    expect(page?.collocations.map((row) => row.partner)).toEqual(['setzen', 'bringen', 'geil'])
    expect(page?.fixedPrepositions[0].example).toEqual({
      englishTranslation: null,
      germanSentence: 'Kommt endlich Bewegung in deinen Arsch?',
    })
    expect(page?.wordFamily).toHaveLength(2)
    expect(page?.compounds).toHaveLength(2)
    expect(page?.wordParts).toHaveLength(2)
    expect(hiddenWords.findHiddenImportKeys).not.toHaveBeenCalled()
  })

  test("on a vulgar word's own page, the option leaves out every relation example, as it does the word's examples", async () => {
    const arsch = word({
      collocations: [
        {
          example: linked('Er hat keinen Arsch in der Hose.', ['haben|verb', 'Hose|noun']),
          id: 'c1',
          partner: 'Hose',
          partnerWord: 'Hose|noun',
          partnerWordType: 'noun',
          pattern: 'verb-prep-noun',
          weak: false,
        },
      ],
      fixedPrepositions: [
        {
          confidence: 'dictionary',
          display: 'der Arsch in + Dat',
          example: linked('Er sitzt auf dem Arsch.', ['sitzen|verb']),
          grammaticalCase: 'dative',
          id: 'f1',
          preposition: 'auf',
        },
      ],
      headword: 'der Arsch',
      id: 4040,
      importKey: 'Arsch|noun',
      lemma: 'Arsch',
      slug: 'der-arsch',
      usageLabels: ['vulgar'],
      wordFamily: [{ distance: 1, id: 'm1', lemma: 'Hose', memberWord: 'Hose|noun', relation: 'related', wordType: 'noun' }],
    })
    const { service } = hidingService(arsch)

    const page = await service.getDetailPage('der-arsch', { hideVulgarAndOffensiveWords: true })

    expect(page?.collocations).toEqual([])
    expect(page?.fixedPrepositions).toEqual([expect.objectContaining({ display: 'der Arsch in + Dat', example: null })])
    expect(page?.wordFamily.map((member) => member.lemma)).toEqual(['Hose'])
  })

  test('hides a vulgar weak collocation too, and does not put a fourth in its place (#230)', async () => {
    const weak = (partner: string) => ({
      example: linked(`Frisches ${partner}.`, []),
      id: partner,
      measures: { score: 40 },
      partner,
      partnerWord: `${partner}|noun`,
      partnerWordType: 'noun' as const,
      pattern: 'adjective-noun' as const,
      weak: true,
    })
    const frisch = word({ collocations: [weak('Arsch'), weak('Brot'), weak('Heu'), weak('Obst')], slug: 'frisch' })
    const { hiddenWords, service } = hidingService(frisch)

    const page = await service.getDetailPage('frisch', { hideVulgarAndOffensiveWords: true })

    expect(hiddenWords.findHiddenImportKeys.mock.calls[0][0]).toContain('Arsch|noun')
    expect(page?.collocations.map((row) => row.partner)).toEqual(['Brot', 'Heu'])
  })

})

describe('word page: a word whose collocations are all weak (#230)', () => {
  const weak = (partner: string, score: null | number, extra: Record<string, unknown> = {}) => ({
    example: example(`Frisches ${partner}.`),
    id: partner,
    measures: { score },
    partner,
    partnerWordType: 'noun' as const,
    pattern: 'adjective-noun' as const,
    weak: true,
    ...extra,
  })
  const frisch = (collocations: NonNullable<Word['collocations']>) =>
    word({ collocations, headword: 'frisch', id: 900, importKey: 'frisch|adjective', lemma: 'frisch', slug: 'frisch', wordType: 'adjective' })
  const page = async (found: Word, linked: Word[] = []) => serviceFor(found, linked).service.getDetailPage('frisch')

  test('shows at most three with an association score of 20 or more, in the stored order, as less certain', async () => {
    const found = await page(
      frisch([
        weak('Luft', 19.9),
        weak('Brot', 20),
        weak('Wind', null),
        weak('Heu', 55),
        weak('Ei', 30, { example: { germanSentence: null } }),
        weak('Gemüse', 21),
        weak('Obst', 90),
      ]),
    )

    expect(found?.collocations.map((row) => row.partner)).toEqual(['Brot', 'Heu', 'Gemüse'])
    expect(found?.collocationsLessCertain).toBe(true)
  })

  test('shows none when no score reaches 20', async () => {
    const found = await page(frisch([weak('Luft', 19.9), weak('Wind', null)]))

    expect(found).toMatchObject({ collocations: [], collocationsLessCertain: false })
  })

  test('shows no weak one beside a normal collocation', async () => {
    const found = await page(frisch([weak('Brot', 4, { weak: false }), weak('Heu', 55)]))

    expect(found?.collocations.map((row) => row.partner)).toEqual(['Brot'])
    expect(found?.collocationsLessCertain).toBe(false)
  })

})
