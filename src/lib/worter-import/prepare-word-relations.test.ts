// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterFormTables,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const word = (row: Omit<WorterWordRow, 'batch' | 'cefr'> & Partial<WorterWordRow>): WorterWordRow => ({
  batch: Math.ceil(row.rank / 100),
  cefr: 'A1',
  ...row,
})

const haben = word({ display: 'haben', id: 5, lemma: 'haben', pos: 'verb', rank: 5 })
const vor = word({ display: 'vor', id: 106, lemma: 'vor', pos: 'preposition', rank: 106 })
const gross = word({ display: 'groß', id: 137, lemma: 'groß', pos: 'adjective', rank: 137 })
const angst = word({ article: 'die', display: 'die Angst', gender: 'f', id: 232, lemma: 'Angst', pos: 'noun', rank: 232 })
const zittern = word({ display: 'zittern', id: 2658, lemma: 'zittern', pos: 'verb', rank: 2658 })

function preparedWord(words: WorterWordRow[], tables: WorterFormTables, importKey: string) {
  const databasePath = createWorterDatabase(words, tables)
  const prepared = prepareBundle({ databasePath, source }).collections.words.find(
    (candidate) => candidate.importKey === importKey,
  )
  if (!prepared) throw new Error(`No prepared word ${importKey}`)
  return prepared
}

describe('prepare: collocations', () => {
  test("lists a word's collocations in Wörter's order with pattern, preposition and case, the example with English and the partner's list word", () => {
    const prepared = preparedWord([haben, vor, gross, angst, zittern], {
      collocations: [
        {
          case: 'Dat',
          case_share: 1,
          count: 842,
          example_de: 'Sie hat vor nichts Angst.',
          example_en: 'She is not afraid of anything.',
          example_id: 533740,
          fixed: 'fixed_prepositions',
          fixed_case: 'Dat',
          leipzig_score: 2611.3,
          partner: 'vor',
          partner_pos: 'preposition',
          partner_word_id: 106,
          pattern: 'noun_preposition',
          score: 6021.2,
          sort: 14,
          source: 'tatoeba+leipzig',
          word_id: 232,
        },
        {
          count: 1687,
          example_de: 'Ich habe Angst.',
          example_en: 'I am afraid.',
          example_id: 783576,
          partner: 'haben',
          partner_pos: 'verb',
          partner_word_id: 5,
          pattern: 'verb_object',
          score: 5052.2,
          sort: 0,
          word_id: 232,
        },
        {
          count: 17,
          example_de: 'Sie zitterte vor Angst.',
          example_en: 'She was trembling with fear.',
          partner: 'zittern',
          partner_pos: 'verb',
          partner_word_id: 2658,
          pattern: 'verb_prep_noun',
          phrase: 'vor Angst zittern',
          prep: 'vor',
          score: 217.8,
          sort: 8,
          word_id: 232,
        },
      ],
    }, 'Angst|noun')

    expect(prepared.collocations).toEqual([
      {
        example: {
          englishTranslation: 'I am afraid.',
          germanSentence: 'Ich habe Angst.',
          kind: 'learner-sentence',
          link: null,
        },
        fixed: null,
        fixedCase: null,
        grammaticalCase: null,
        measures: { caseShare: null, count: 1687, leipzigScore: null, score: 5052.2 },
        partner: 'haben',
        partnerWord: 'haben|verb',
        partnerWordType: 'verb',
        pattern: 'verb-object',
        phrase: null,
        preposition: null,
        weak: false,
      },
      {
        example: {
          englishTranslation: 'She was trembling with fear.',
          germanSentence: 'Sie zitterte vor Angst.',
          kind: 'learner-sentence',
          link: null,
        },
        fixed: null,
        fixedCase: null,
        grammaticalCase: null,
        measures: { caseShare: null, count: 17, leipzigScore: null, score: 217.8 },
        partner: 'zittern',
        partnerWord: 'zittern|verb',
        partnerWordType: 'verb',
        pattern: 'verb-prep-noun',
        phrase: 'vor Angst zittern',
        preposition: 'vor',
        weak: false,
      },
      {
        example: {
          englishTranslation: 'She is not afraid of anything.',
          germanSentence: 'Sie hat vor nichts Angst.',
          kind: 'learner-sentence',
          link: null,
        },
        fixed: 'fixed-prepositions',
        fixedCase: 'dative',
        grammaticalCase: 'dative',
        measures: { caseShare: 1, count: 842, leipzigScore: 2611.3, score: 6021.2 },
        partner: 'vor',
        partnerWord: 'vor|preposition',
        partnerWordType: 'preposition',
        pattern: 'noun-preposition',
        phrase: null,
        preposition: null,
        weak: false,
      },
    ])
  })
})

describe('prepare: collocation details', () => {
  const base = {
    example_de: 'Ich habe Angst.',
    partner: 'haben',
    partner_pos: 'verb',
    pattern: 'verb_object',
    sort: 0,
    word_id: 232,
  }

  test('keeps a weak collocation, marked weak, and a news example with its article link', () => {
    const prepared = preparedWord([haben, angst], {
      collocations: [
        { ...base, partner_word_id: 5, weak: 1 },
        {
          ...base,
          example_de: 'Die Angst wächst.',
          example_source: 'leipzig',
          example_url: 'https://example.org/artikel',
          partner: 'wachsen',
          pattern: 'verb_adverb',
          sort: 1,
        },
      ],
    }, 'Angst|noun')

    expect(prepared.collocations?.map((collocation) => [collocation.partner, collocation.weak, collocation.partnerWord, collocation.example])).toEqual([
      ['haben', true, 'haben|verb', { englishTranslation: null, germanSentence: 'Ich habe Angst.', kind: 'learner-sentence', link: null }],
      ['wachsen', false, null, { englishTranslation: null, germanSentence: 'Die Angst wächst.', kind: 'news-sentence', link: 'https://example.org/artikel' }],
    ])
  })

  test('stops on an unknown collocation pattern', () => {
    expect(() => preparedWord([angst], { collocations: [{ ...base, pattern: 'noun_noun' }] }, 'Angst|noun')).toThrow(
      /Unknown Wörter collocation pattern "noun_noun"/,
    )
  })

  test('leaves out where Wörter found the collocation and its source sentence id', () => {
    const prepared = preparedWord([angst], { collocations: [{ ...base, example_id: 783576, source: 'tatoeba+leipzig' }] }, 'Angst|noun')

    expect(JSON.stringify(prepared.collocations)).not.toMatch(/783576|tatoeba/)
  })
})

describe('prepare: fixed prepositions', () => {
  test("lists an adjective's or noun's fixed prepositions with case, display, English, confidence, example and note", () => {
    const prepared = preparedWord([angst], {
      fixed_prepositions: [
        {
          case: 'Dat',
          confidence: 'dictionary',
          count: 842,
          display: 'die Angst vor + Dat',
          english: 'fear of',
          example_de: 'Sie hat vor nichts Angst.',
          example_en: 'She is not afraid of anything.',
          example_id: 533740,
          example_source: 'tatoeba',
          lift: 209,
          object_count: 378,
          preposition: 'vor',
          share: 0.482,
          sort: 0,
          sources: '["worter", "tatoeba", "leipzig"]',
          word_id: 232,
        },
        {
          case: 'Akk',
          confidence: 'co-occurrence',
          display: 'die Angst um + Akk',
          note: 'seen 1x in Tatoeba, below the corpus bar',
          preposition: 'um',
          sort: 1,
          word_id: 232,
        },
      ],
    }, 'Angst|noun')

    expect(prepared.fixedPrepositions).toEqual([
      {
        confidence: 'dictionary',
        display: 'die Angst vor + Dat',
        english: 'fear of',
        example: {
          englishTranslation: 'She is not afraid of anything.',
          germanSentence: 'Sie hat vor nichts Angst.',
          kind: 'learner-sentence',
          link: null,
        },
        grammaticalCase: 'dative',
        measures: { caseShare: null, count: 842, lift: 209, objectCount: 378, share: 0.482 },
        note: null,
        preposition: 'vor',
      },
      {
        confidence: 'co-occurrence',
        display: 'die Angst um + Akk',
        english: null,
        example: null,
        grammaticalCase: 'accusative',
        measures: { caseShare: null, count: 1, lift: null, objectCount: 0, share: null },
        note: 'seen 1x in Tatoeba, below the corpus bar',
        preposition: 'um',
      },
    ])
    expect(JSON.stringify(prepared.fixedPrepositions)).not.toMatch(/533740|"worter"/)
  })
})
