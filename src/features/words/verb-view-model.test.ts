import type { Word } from '@payload-types'
import { describe, expect, test } from 'vitest'

import { WordService } from './service'

type Verb = NonNullable<Word['verb']>

function word(overrides: Partial<Word> = {}): Word {
  return {
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { meanings: [{ meaning: 'go' }] },
    headword: 'gehen',
    id: 34,
    lemma: 'gehen',
    lifecycleStatus: 'active',
    slug: 'gehen',
    updatedAt: '2026-01-01T00:00:00.000Z',
    wordType: 'verb',
    ...overrides,
  }
}

const cells = (rows: [string, string, string][]): Verb['conjugation'] =>
  rows.map(([tense, person, form], index) => ({
    form,
    id: `c-${index}`,
    person: person as 'first-singular',
    tense: tense as 'present',
  }))

const gehen: Verb = {
  ablaut: 'e – i – a',
  auxiliaries: ['sein'],
  auxiliaryNote: null,
  // Stored out of grammar order: the page puts tenses and persons in order.
  conjugation: cells([
    ['imperative', 'second-singular', 'geh! / gehe!'],
    ['perfect', 'third-singular', 'ist gegangen'],
    ['present', 'second-singular', 'gehst'],
    ['present', 'first-singular', 'gehe'],
    ['imperative', 'formal', 'gehen Sie!'],
  ]),
  irregular: true,
  meaningPatterns: [
    { englishMeaning: 'to be approaching', id: 'm-0', pattern: 'with auf (+ accusative) ‘a specific time’' },
    { englishMeaning: null, id: 'm-1', pattern: 'with genitive and Weg' },
  ],
  objectCases: [],
  partizip2: 'gegangen',
  praeteritum: 'ging',
  prepositions: [
    { grammaticalCase: 'accusative', id: 'p-0', preposition: 'in' },
    { grammaticalCase: null, id: 'p-1', preposition: 'hinter' },
  ],
  present3sg: 'geht',
  presentChange: null,
  reflexive: null,
  reflexiveShare: null,
  reflexiveUse: null,
  separable: false,
  separablePrefix: null,
  strongClass: 7,
  transitivity: 'intransitive',
  verbType: 'strong',
}

const service = new WordService()

function verbOf(overrides: Partial<Word> = {}) {
  const page = service.toDetailPage(word(overrides), [], [])
  if (!page) throw new Error('No page')
  return page.verb
}

describe('word page: verb forms', () => {
  test('gehen: principal parts, auxiliary sein, verb type with ablaut and strong class', () => {
    expect(verbOf({ verb: gehen })).toMatchObject({
      ablaut: 'e – i – a',
      auxiliaries: ['sein'],
      auxiliaryNote: null,
      irregular: true,
      principalParts: {
        infinitive: 'gehen',
        partizip2: 'gegangen',
        praeteritum: 'ging',
        present3sg: 'geht',
      },
      separablePrefix: null,
      strongClass: 7,
      verbType: 'strong',
    })
  })

  test("the perfect's example is the imported Perfekt cell, not built from auxiliary and participle", () => {
    const wachsen = verbOf({
      headword: 'wachsen',
      lemma: 'wachsen',
      verb: {
        ...gehen,
        auxiliaries: ['sein', 'haben'],
        conjugation: cells([
          ['perfect', 'first-singular', 'bin gewachsen / habe gewachst'],
          ['perfect', 'third-singular', 'ist gewachsen / hat gewachst'],
        ]),
        partizip2: 'gewachsen / gewachst',
      },
    })

    expect(wachsen?.perfectExample).toBe('ist gewachsen / hat gewachst')
    expect(verbOf({ verb: { ...gehen, conjugation: [] } })?.perfectExample).toBeNull()
  })

  test('the conjugation as one table per tense or mood, in grammar order, persons in order, alternatives kept', () => {
    expect(verbOf({ verb: gehen })?.conjugation).toEqual([
      {
        rows: [
          { form: 'gehe', person: 'first-singular' },
          { form: 'gehst', person: 'second-singular' },
        ],
        tense: 'present',
      },
      { rows: [{ form: 'ist gegangen', person: 'third-singular' }], tense: 'perfect' },
      {
        rows: [
          { form: 'geh! / gehe!', person: 'second-singular' },
          { form: 'gehen Sie!', person: 'formal' },
        ],
        tense: 'imperative',
      },
    ])
  })

  test('valency: transitivity, meaning patterns and prepositions with their case', () => {
    expect(verbOf({ verb: gehen })).toMatchObject({
      meaningPatterns: [
        { englishMeaning: 'to be approaching', pattern: 'with auf (+ accusative) ‘a specific time’' },
        { englishMeaning: null, pattern: 'with genitive and Weg' },
      ],
      objectCases: [],
      prepositions: [
        { grammaticalCase: 'accusative', preposition: 'in' },
        { grammaticalCase: null, preposition: 'hinter' },
      ],
      reflexive: null,
      transitivity: 'intransitive',
    })
  })

  test('sich freuen: reflexive use with its share, its prepositions and accusative object', () => {
    expect(
      verbOf({
        headword: 'freuen',
        lemma: 'freuen',
        verb: {
          ...gehen,
          objectCases: ['accusative'],
          prepositions: [
            { grammaticalCase: 'accusative', id: 'p-0', preposition: 'auf' },
            { grammaticalCase: 'accusative', id: 'p-1', preposition: 'über' },
          ],
          reflexive: 'accusative',
          reflexiveShare: 0.67,
          reflexiveUse: 'often',
          transitivity: null,
        },
      }),
    ).toMatchObject({
      objectCases: ['accusative'],
      prepositions: [
        { grammaticalCase: 'accusative', preposition: 'auf' },
        { grammaticalCase: 'accusative', preposition: 'über' },
      ],
      reflexive: { infinitive: 'sich freuen', pronoun: 'accusative', share: 0.67, use: 'often' },
      transitivity: null,
    })
  })

  test('a separable verb shows its prefix; an unknown transitivity is not shown', () => {
    expect(
      verbOf({
        headword: 'anfangen',
        lemma: 'anfangen',
        verb: { ...gehen, separable: true, separablePrefix: 'an', transitivity: 'unknown' },
      }),
    ).toMatchObject({ separablePrefix: 'an', transitivity: null })
  })

  test('a verb used reflexively only sometimes, without a reflexive pronoun, still shows its use', () => {
    expect(
      verbOf({ verb: { ...gehen, reflexive: null, reflexiveShare: null, reflexiveUse: 'also' } })?.reflexive,
    ).toEqual({ infinitive: 'sich gehen', pronoun: null, share: null, use: 'also' })
  })

  test('a word that is not a verb, or a verb without any verb data, has no verb section', () => {
    expect(verbOf({ verb: gehen, wordType: 'noun' })).toBeNull()
    expect(verbOf({ verb: undefined })).toBeNull()
    expect(
      verbOf({
        verb: {
          auxiliaries: [],
          conjugation: [],
          meaningPatterns: [],
          objectCases: null,
          prepositions: [],
        },
      }),
    ).toBeNull()
  })
})
