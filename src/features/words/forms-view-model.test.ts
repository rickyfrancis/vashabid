import type { GenderRule, Word } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { WordService } from './service'

function word(overrides: Partial<Word> = {}): Word {
  return {
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'woman' }] },
    gender: 'die',
    headword: 'die Frau',
    id: 112,
    lemma: 'Frau',
    lifecycleStatus: 'active',
    slug: 'die-frau',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'noun',
    ...overrides,
  }
}

const frauCases: NonNullable<NonNullable<Word['noun']>['cases']> = [
  ['nominative', 'singular', 'die Frau'],
  ['nominative', 'plural', 'die Frauen'],
  ['accusative', 'singular', 'die Frau'],
  ['accusative', 'plural', 'die Frauen'],
  ['dative', 'singular', 'der Frau'],
  ['dative', 'plural', 'den Frauen'],
  ['genitive', 'singular', 'der Frau'],
  ['genitive', 'plural', 'der Frauen'],
].map(([grammaticalCase, number, form], index) => ({
  form,
  grammaticalCase: grammaticalCase as 'nominative',
  id: `row-${index}`,
  number: number as 'singular',
}))

function genderRule(overrides: Partial<GenderRule> = {}): GenderRule {
  return {
    article: 'das',
    createdAt: '2026-01-01T00:00:00.000Z',
    ending: '-chen',
    id: 7,
    lifecycleStatus: 'active',
    reliability: 0.971,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const service = new WordService()

describe('word page: noun forms', () => {
  test('shows the four cases in both numbers, in grammar order, with article, plural and genitive', () => {
    const page = service.toDetailPage(
      word({
        noun: {
          allArticles: ['die'],
          article: 'die',
          // Stored in another order: the page still lists Nominativ first.
          cases: [...frauCases].reverse(),
          genitive: 'Frau',
          pluralPattern: '-(e)n',
        },
        pluralForm: 'Frauen',
      }),
      [],
      [],
    )

    expect(page?.noun).toMatchObject({
      allArticles: ['die'],
      article: 'die',
      cases: [
        { grammaticalCase: 'nominative', plural: 'die Frauen', singular: 'die Frau' },
        { grammaticalCase: 'accusative', plural: 'die Frauen', singular: 'die Frau' },
        { grammaticalCase: 'dative', plural: 'den Frauen', singular: 'der Frau' },
        { grammaticalCase: 'genitive', plural: 'der Frauen', singular: 'der Frau' },
      ],
      gender: 'die',
      genderException: false,
      genderRule: null,
      genderTendency: null,
      genitive: 'Frau',
      pluralForm: 'Frauen',
      pluralIssue: null,
      pluralOnly: false,
      pluralPattern: '-(e)n',
      singularOnly: false,
    })
  })

  test('a noun without case forms has no case table; a plural-only one shows only its plural', () => {
    const page = service.toDetailPage(
      word({
        gender: null,
        headword: 'die Leute',
        noun: {
          article: 'die',
          cases: [
            { form: 'die Leute', grammaticalCase: 'nominative', number: 'plural' },
          ],
          pluralIssue: 'plural only',
          pluralOnly: true,
        },
      }),
      [],
      [],
    )

    expect(page?.noun).toMatchObject({
      article: 'die',
      cases: [{ grammaticalCase: 'nominative', plural: 'die Leute', singular: null }],
      pluralIssue: 'plural only',
      pluralOnly: true,
    })
    expect(service.toDetailPage(word(), [], [])?.noun?.cases).toEqual([])
  })

  test('shows the gender rule the ending follows, or that the noun is an exception to it', () => {
    const maedchen = service.toDetailPage(
      word({ gender: 'das', headword: 'das Mädchen', noun: { genderRule: 7 } }),
      [],
      [],
      [],
      [],
      [genderRule()],
    )
    const moment = service.toDetailPage(
      word({ gender: 'der', headword: 'der Moment', noun: { genderException: true, genderRule: 8 } }),
      [],
      [],
      [],
      [],
      [genderRule({ ending: '-ment', id: 8, reliability: 0.954 })],
    )

    expect(maedchen?.noun).toMatchObject({
      genderException: false,
      genderRule: { anchor: 'rule-chen', article: 'das', ending: '-chen', reliability: 0.971 },
    })
    expect(moment?.noun).toMatchObject({
      genderException: true,
      genderRule: { anchor: 'rule-ment', article: 'das', ending: '-ment' },
    })
  })

  test.each([
    ['der Lehrer', 'der', {}, { anchor: 'rule-er', article: 'der', ending: '-er', exception: false }],
    ['das Auge', 'das', {}, { anchor: 'rule-e', article: 'die', ending: '-e', exception: true }],
    ['der Tisch', 'der', {}, null],
    ['die Toilette', 'die', { genderRule: 7 }, null],
    ['der See', 'der', { allArticles: ['der', 'die'] }, null],
  ] as const)('the weaker hint of %s, where no gender rule applies (#280)', (headword, gender, noun, tendency) => {
    const page = service.toDetailPage(word({ gender, headword, noun: { ...noun } as Word['noun'] }), [], [])

    if (tendency) expect(page?.noun?.genderTendency).toMatchObject(tendency)
    else expect(page?.noun?.genderTendency).toBeNull()
  })

  test('loads the noun’s gender rule, and shows none when the rule is not public', async () => {
    const wordRepository = {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn().mockResolvedValue(word({ noun: { genderRule: 7 } })),
      findPublishedPage: vi.fn(),
    }
    const topics = { findForBrowse: vi.fn().mockResolvedValue([]) }
    const grammar = { findPublishedByRelatedWordID: vi.fn().mockResolvedValue([]) }
    const scenarios = { findPublishedByKeyWordID: vi.fn().mockResolvedValue([]) }
    const genderRules = { findPublishedByIDs: vi.fn().mockResolvedValue([genderRule()]) }
    const withRule = new WordService(wordRepository, topics, grammar, scenarios, genderRules, undefined, {
      findPublishedByWordID: vi.fn().mockResolvedValue([]),
    })

    expect((await withRule.getDetailPage('die-frau'))?.noun?.genderRule).toMatchObject({
      ending: '-chen',
    })
    expect(genderRules.findPublishedByIDs).toHaveBeenCalledWith([7])

    genderRules.findPublishedByIDs.mockResolvedValue([])
    expect((await withRule.getDetailPage('die-frau'))?.noun?.genderRule).toBeNull()
  })

  test('a word that is not a noun has no noun section', () => {
    expect(service.toDetailPage(word({ wordType: 'verb' }), [], [])?.noun).toBeNull()
  })
})

describe('word page: adjective forms', () => {
  test('shows comparative, superlative and one declension table per declension, cases × genders', () => {
    const page = service.toDetailPage(
      word({
        adjective: {
          comparative: 'besser',
          declension: [
            { declension: 'strong', form: 'guter', gender: 'masculine', grammaticalCase: 'nominative' },
            { declension: 'strong', form: 'gute', gender: 'plural', grammaticalCase: 'nominative' },
            { declension: 'strong', form: 'guten', gender: 'masculine', grammaticalCase: 'genitive' },
            { declension: 'mixed', form: 'ein guter', gender: 'masculine', grammaticalCase: 'nominative' },
            { declension: 'weak', form: 'der gute', gender: 'masculine', grammaticalCase: 'nominative' },
          ],
          superlative: 'am besten',
        },
        gender: null,
        headword: 'gut',
        lemma: 'gut',
        wordType: 'adjective',
      }),
      [],
      [],
    )

    expect(page?.adjective).toEqual({
      comparative: 'besser',
      declensions: [
        {
          declension: 'strong',
          rows: [
            {
              forms: { feminine: null, masculine: 'guter', neuter: null, plural: 'gute' },
              grammaticalCase: 'nominative',
            },
            {
              forms: { feminine: null, masculine: 'guten', neuter: null, plural: null },
              grammaticalCase: 'genitive',
            },
          ],
        },
        {
          declension: 'weak',
          rows: [
            {
              forms: { feminine: null, masculine: 'der gute', neuter: null, plural: null },
              grammaticalCase: 'nominative',
            },
          ],
        },
        {
          declension: 'mixed',
          rows: [
            {
              forms: { feminine: null, masculine: 'ein guter', neuter: null, plural: null },
              grammaticalCase: 'nominative',
            },
          ],
        },
      ],
      superlative: 'am besten',
    })
  })

  test('a word without comparison or declension has no adjective section', () => {
    expect(service.toDetailPage(word(), [], [])?.adjective).toBeNull()
    expect(
      service.toDetailPage(word({ adjective: { comparative: ' ', declension: [] } }), [], [])
        ?.adjective,
    ).toBeNull()
  })
})

describe('word page: preposition forms', () => {
  test('shows the case a preposition governs and what a contraction contracts', () => {
    const im = service.toDetailPage(
      word({
        gender: null,
        headword: 'im',
        lemma: 'im',
        preposition: { contractionOf: 'in dem', governedCases: ['dative'] },
        wordType: 'preposition-contraction',
      }),
      [],
      [],
    )
    const inPreposition = service.toDetailPage(
      word({
        gender: null,
        headword: 'in',
        lemma: 'in',
        preposition: { caseNote: ' Two-way preposition. ', governedCases: ['accusative', 'dative'] },
        wordType: 'preposition',
      }),
      [],
      [],
    )

    expect(im?.preposition).toEqual({
      caseNote: null,
      contractionOf: 'in dem',
      governedCases: ['dative'],
    })
    expect(inPreposition?.preposition).toEqual({
      caseNote: 'Two-way preposition.',
      contractionOf: null,
      governedCases: ['accusative', 'dative'],
    })
  })

  test('a word without a governed case or contraction has no preposition section', () => {
    expect(service.toDetailPage(word(), [], [])?.preposition).toBeNull()
  })
})
