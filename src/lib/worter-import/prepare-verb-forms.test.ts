// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterConjugationRow,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const gehen: WorterWordRow = {
  ablaut: 'e – i – a',
  auxiliary: 'sein',
  auxiliary_note: null,
  batch: 1,
  cefr: 'A1',
  display: 'gehen',
  english: '["go"]',
  id: 34,
  is_irregular: 1,
  lemma: 'gehen',
  object_cases: '[]',
  partizip2: 'gegangen',
  pos: 'verb',
  praeteritum: 'ging',
  prepositions: '["in + Akk", "zu + Dat", "nach + Dat"]',
  present_3sg: 'geht',
  present_change: null,
  rank: 34,
  separable: 0,
  strong_class: 7,
  transitivity: 'intransitive',
  valency:
    '[{"en": "to be (on); to be paid for (by)", "pattern": "with auf (+ accusative) ‘the payer’"}]',
  verb_type: 'irregular (strong)',
}

function conjugation(
  wordID: number,
  cells: readonly (readonly [string, string, string])[],
): WorterConjugationRow[] {
  return cells.map(([tense, person, form], sort) => ({ form, person, sort, tense, word_id: wordID }))
}

const gehenConjugation = conjugation(34, [
  ['Präsens', 'ich', 'gehe'],
  ['Präsens', 'du', 'gehst'],
  ['Präsens', 'er/sie/es', 'geht'],
  ['Präsens', 'wir', 'gehen'],
  ['Präsens', 'ihr', 'geht'],
  ['Präsens', 'sie/Sie', 'gehen'],
  ['Präteritum', 'ich', 'ging'],
  ['Perfekt', 'ich', 'bin gegangen'],
  ['Plusquamperfekt', 'ich', 'war gegangen'],
  ['Futur I', 'ich', 'werde gehen'],
  ['Futur II', 'ich', 'werde gegangen sein'],
  ['Konjunktiv I', 'ich', 'gehe'],
  ['Konjunktiv II', 'ich', 'ginge'],
  ['Konjunktiv II (würde)', 'ich', 'würde gehen'],
  ['Imperativ', 'du', 'geh! / gehe!'],
  ['Imperativ', 'ihr', 'geht!'],
  ['Imperativ', 'Sie', 'gehen Sie!'],
])

function prepareVerbs(words: WorterWordRow[], conjugations: WorterConjugationRow[] = []) {
  const databasePath = createWorterDatabase(words, { conjugations })
  return prepareBundle({ databasePath, source }).collections.words
}

describe('prepare: verb forms', () => {
  test("gehen carries its principal parts, auxiliary sein, ablaut, strong class and verb type", () => {
    const [word] = prepareVerbs([gehen], gehenConjugation)

    expect(word.verb).toMatchObject({
      ablaut: 'e – i – a',
      auxiliaries: ['sein'],
      auxiliaryNote: null,
      irregular: true,
      partizip2: 'gegangen',
      praeteritum: 'ging',
      present3sg: 'geht',
      presentChange: null,
      separable: false,
      separablePrefix: null,
      strongClass: 7,
      verbType: 'strong',
    })
  })

  test('the full conjugation: every tense and mood × person in Wörter’s order, alternatives kept', () => {
    const [word] = prepareVerbs([gehen], gehenConjugation)

    expect(word.verb?.conjugation).toEqual([
      { form: 'gehe', person: 'first-singular', tense: 'present' },
      { form: 'gehst', person: 'second-singular', tense: 'present' },
      { form: 'geht', person: 'third-singular', tense: 'present' },
      { form: 'gehen', person: 'first-plural', tense: 'present' },
      { form: 'geht', person: 'second-plural', tense: 'present' },
      { form: 'gehen', person: 'third-plural', tense: 'present' },
      { form: 'ging', person: 'first-singular', tense: 'preterite' },
      { form: 'bin gegangen', person: 'first-singular', tense: 'perfect' },
      { form: 'war gegangen', person: 'first-singular', tense: 'pluperfect' },
      { form: 'werde gehen', person: 'first-singular', tense: 'future-1' },
      { form: 'werde gegangen sein', person: 'first-singular', tense: 'future-2' },
      { form: 'gehe', person: 'first-singular', tense: 'subjunctive-1' },
      { form: 'ginge', person: 'first-singular', tense: 'subjunctive-2' },
      { form: 'würde gehen', person: 'first-singular', tense: 'subjunctive-2-wuerde' },
      { form: 'geh! / gehe!', person: 'second-singular', tense: 'imperative' },
      { form: 'geht!', person: 'second-plural', tense: 'imperative' },
      { form: 'gehen Sie!', person: 'formal', tense: 'imperative' },
    ])
  })

  test('valency: object cases as measured, transitivity, meaning patterns and prepositions with their case', () => {
    const [word] = prepareVerbs([gehen], gehenConjugation)

    expect(word.verb).toMatchObject({
      meaningPatterns: [
        { englishMeaning: 'to be (on); to be paid for (by)', pattern: 'with auf (+ accusative) ‘the payer’' },
      ],
      objectCases: [],
      prepositions: [
        { grammaticalCase: 'accusative', preposition: 'in' },
        { grammaticalCase: 'dative', preposition: 'zu' },
        { grammaticalCase: 'dative', preposition: 'nach' },
      ],
      transitivity: 'intransitive',
    })
  })

  test('sich freuen: reflexive, its reflexive share and reflexive use, accusative object, prepositions', () => {
    const [word] = prepareVerbs([
      {
        ...gehen,
        ablaut: null,
        auxiliary: 'haben',
        display: 'freuen',
        id: 387,
        is_irregular: 0,
        lemma: 'freuen',
        object_cases: '["Akk"]',
        partizip2: 'gefreut',
        praeteritum: 'freute',
        prepositions: '["auf + Akk", "über + Akk", "für + Akk"]',
        present_3sg: 'freut',
        rank: 387,
        reflexive: 'sich',
        reflexive_share: 0.67,
        reflexive_use: 'often',
        strong_class: null,
        transitivity: null,
        valency: null,
        verb_type: 'regular',
      },
    ])

    expect(word.verb).toMatchObject({
      auxiliaries: ['haben'],
      irregular: false,
      meaningPatterns: [],
      objectCases: ['accusative'],
      prepositions: [
        { grammaticalCase: 'accusative', preposition: 'auf' },
        { grammaticalCase: 'accusative', preposition: 'über' },
        { grammaticalCase: 'accusative', preposition: 'für' },
      ],
      reflexive: 'accusative',
      reflexiveShare: 0.67,
      reflexiveUse: 'often',
      strongClass: null,
      transitivity: null,
      verbType: 'regular',
    })
  })

  test('a dative reflexive, a preposition without a case, both auxiliaries in Wörter’s order with their note', () => {
    const [word] = prepareVerbs([
      {
        ...gehen,
        auxiliary: 'sein/haben',
        auxiliary_note: 'depends on the meaning: usually sein for movement',
        display: 'fahren',
        lemma: 'fahren',
        object_cases: '["Dat", "Akk"]',
        prepositions: '["hinter", "mit + Dat"]',
        reflexive: 'sich (Dat)',
        reflexive_share: 0.31,
        reflexive_use: 'also',
      },
    ])

    expect(word.verb).toMatchObject({
      auxiliaries: ['sein', 'haben'],
      auxiliaryNote: 'depends on the meaning: usually sein for movement',
      objectCases: ['dative', 'accusative'],
      prepositions: [
        { grammaticalCase: null, preposition: 'hinter' },
        { grammaticalCase: 'dative', preposition: 'mit' },
      ],
      reflexive: 'dative',
    })
  })

  test('a separable verb carries its prefix (fängt an, macht wieder gut), so its split forms find it', () => {
    const words = prepareVerbs([
      {
        ...gehen,
        display: 'anfangen',
        id: 295,
        lemma: 'anfangen',
        present_3sg: 'fängt an',
        present_change: 'du fängst an, er fängt an',
        praeteritum: 'fing an',
        rank: 295,
        separable: 1,
      },
      {
        ...gehen,
        display: 'wiedergutmachen',
        id: 9000,
        lemma: 'wiedergutmachen',
        present_3sg: 'macht wieder gut',
        praeteritum: 'machte wieder gut',
        rank: 9000,
        separable: 1,
      },
      {
        ...gehen,
        display: 'schwerfallen',
        id: 9001,
        lemma: 'schwerfallen',
        present_3sg: null,
        praeteritum: 'fiel schwer',
        rank: 9001,
        separable: 1,
      },
      {
        ...gehen,
        display: 'klarkommen',
        id: 9002,
        lemma: 'klarkommen',
        present_3sg: 'kommt/kömmt klar',
        rank: 9002,
        separable: 1,
      },
    ])

    expect(words.map((word) => [word.lemma, word.verb?.separable, word.verb?.separablePrefix])).toEqual([
      ['anfangen', true, 'an'],
      ['wiedergutmachen', true, 'wiedergut'],
      ['schwerfallen', true, 'schwer'],
      ['klarkommen', true, 'klar'],
    ])
    expect(words[0].verb?.presentChange).toBe('du fängst an, er fängt an')
  })

  test('a meaning pattern without English keeps its pattern (aussehen: with nach + dative)', () => {
    const [word] = prepareVerbs([
      { ...gehen, valency: '[{"en": "", "pattern": "with nach (+ dative) ‘like someone/something’"}]' },
    ])

    expect(word.verb?.meaningPatterns).toEqual([
      { englishMeaning: null, pattern: 'with nach (+ dative) ‘like someone/something’' },
    ])
  })

  test('a word that is not a verb has no verb forms', () => {
    const [word] = prepareVerbs([
      { batch: 1, cefr: 'A1', display: 'gut', lemma: 'gut', pos: 'adjective', rank: 35 },
    ])

    expect(word.verb).toBeUndefined()
  })

  test.each([
    ['tense', { tense: 'Supinum' }],
    ['person', { person: 'man' }],
  ])('an unknown Wörter %s stops prepare', (_what, cell) => {
    const databasePath = createWorterDatabase([gehen], {
      conjugations: [{ ...gehenConjugation[0], ...cell }],
    })

    expect(() => prepareBundle({ databasePath, source })).toThrow(/Unknown Wörter .* for gehen/)
  })

  test.each([
    ['auxiliary', { auxiliary: 'werden' }],
    ['verb type', { verb_type: 'weak' }],
    ['reflexive', { reflexive: 'mich' }],
    ['reflexive use', { reflexive_use: 'never' }],
    ['transitivity', { transitivity: 'ditransitive' }],
    ['object case', { object_cases: '["Nom"]' }],
  ])('an unknown Wörter %s stops prepare', (_what, columns) => {
    const databasePath = createWorterDatabase([{ ...gehen, ...columns }])

    expect(() => prepareBundle({ databasePath, source })).toThrow(/Unknown Wörter .* for gehen/)
  })
})
