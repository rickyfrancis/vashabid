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
          words: [],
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
          words: ['vor|preposition'],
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
          words: ['vor|preposition'],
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
      ['haben', true, 'haben|verb', { englishTranslation: null, germanSentence: 'Ich habe Angst.', kind: 'learner-sentence', link: null, words: [] }],
      ['wachsen', false, null, { englishTranslation: null, germanSentence: 'Die Angst wächst.', kind: 'news-sentence', link: 'https://example.org/artikel', words: [] }],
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

describe('prepare: the list words in a relation example', () => {
  const arsch = word({ article: 'der', display: 'der Arsch', gender: 'm', id: 4040, lemma: 'Arsch', pos: 'noun', rank: 4040 })
  const bewegung = word({ article: 'die', display: 'die Bewegung', gender: 'f', id: 1206, lemma: 'Bewegung', pos: 'noun', rank: 1206 })
  const setzen = word({ display: 'setzen', id: 420, lemma: 'setzen', pos: 'verb', rank: 420 })

  test("links each collocation and fixed preposition example as #24 links a sentence: the list words in it, in order, the word itself left out", () => {
    const prepared = preparedWord([haben, vor, angst, arsch, bewegung, setzen], {
      collocations: [
        {
          example_de: 'Setz deinen Arsch in Bewegung!',
          example_en: 'Get your ass moving!',
          partner: 'setzen',
          partner_pos: 'verb',
          partner_word_id: 420,
          pattern: 'verb_prep_noun',
          prep: 'in',
          sort: 0,
          word_id: 1206,
        },
      ],
      fixed_prepositions: [
        {
          case: 'Akk',
          confidence: 'dictionary',
          display: 'die Bewegung in + Akk',
          example_de: 'Bewegung in die Sache bringen, Arsch und Angst.',
          example_source: 'tatoeba',
          preposition: 'in',
          sort: 0,
          word_id: 1206,
        },
      ],
    }, 'Bewegung|noun')

    expect(prepared.collocations?.[0].example.words).toEqual(['Arsch|noun'])
    expect(prepared.fixedPrepositions?.[0].example?.words).toEqual(['Arsch|noun', 'Angst|noun'])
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
          words: [],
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

const aengstlich = word({ display: 'ängstlich', id: 3897, lemma: 'ängstlich', pos: 'adjective', rank: 3897 })
const angsthase = word({ article: 'der', display: 'der Angsthase', gender: 'm', id: 7379, lemma: 'Angsthase', pos: 'noun', rank: 7379 })
const hase = word({ article: 'der', display: 'der Hase', gender: 'm', id: 3073, lemma: 'Hase', pos: 'noun', rank: 3073 })

describe('prepare: word family', () => {
  test("lists only the family members Wörter shows, in its order, with relation, distance, via and the member's list word", () => {
    const prepared = preparedWord([angst, aengstlich], {
      word_family: [
        { member_lemma: 'ängstigen', member_pos: 'verb', relation: 'derived', sort: 1, word_id: 232 },
        { member_lemma: 'ängstlich', member_pos: 'adjective', member_word_id: 3897, relation: 'derived', sort: 0, word_id: 232 },
        { distance: 2, member_lemma: 'verängstigen', member_pos: 'verb', relation: 'derived-of-derived', sort: 3, via: 'ängstigen', word_id: 232 },
        { member_lemma: 'angstfrei', member_pos: 'adjective', relation: 'derived', shown: 0, sort: 4, word_id: 232 },
      ],
    }, 'Angst|noun')

    expect(prepared.wordFamily).toEqual([
      { distance: 1, lemma: 'ängstlich', memberWord: 'ängstlich|adjective', relation: 'derived', via: null, wordType: 'adjective' },
      { distance: 1, lemma: 'ängstigen', memberWord: null, relation: 'derived', via: null, wordType: 'verb' },
      { distance: 2, lemma: 'verängstigen', memberWord: null, relation: 'derived-of-derived', via: 'ängstigen', wordType: 'verb' },
    ])
  })

  test('stops on an unknown family relation', () => {
    expect(() =>
      preparedWord([angst], { word_family: [{ member_lemma: 'x', member_pos: 'noun', relation: 'cousin', sort: 0, word_id: 232 }] }, 'Angst|noun'),
    ).toThrow(/Unknown Wörter family relation "cousin"/)
  })
})

describe('prepare: compounds and how the word is built', () => {
  test('lists only the common compounds that contain the word, with position, linking element and list word', () => {
    const prepared = preparedWord([angst, angsthase], {
      word_compounds: [
        { compound_lemma: 'Angsthase', compound_pos: 'noun', compound_word_id: 7379, position: 'first', sort: 0, word_id: 232 },
        { compound_lemma: 'Todesangst', compound_pos: 'noun', linking: 'es', position: 'last', sort: 1, word_id: 232 },
        { common: 0, compound_lemma: 'Kriegsangst', compound_pos: 'noun', linking: 's', position: 'last', sort: 7, word_id: 232 },
      ],
    }, 'Angst|noun')

    expect(prepared.compounds).toEqual([
      { compoundWord: 'Angsthase|noun', lemma: 'Angsthase', linking: null, position: 'first', wordType: 'noun' },
      { compoundWord: null, lemma: 'Todesangst', linking: 'es', position: 'last', wordType: 'noun' },
    ])
  })

  describe('a word with only rare compounds (#237)', () => {
    const rare = (compound_lemma: string, sort: number, figures: { common?: number; news_pm?: number; sub_pm?: number }) => ({
      common: 0,
      compound_lemma,
      compound_pos: 'noun',
      position: 'last',
      sort,
      word_id: 232,
      ...figures,
    })
    const compoundsOf = (word_compounds: ReturnType<typeof rare>[]) =>
      preparedWord([angst], { word_compounds }, 'Angst|noun').compounds?.map((compound) => compound.lemma)

    test("gets its five most frequent, in Wörter's order", () => {
      const seven = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, index) => rare(`${name}angst`, index, { news_pm: 0.45 - index * 0.05 }))

      expect(compoundsOf(seven)).toEqual(['Aangst', 'Bangst', 'Cangst', 'Dangst', 'Eangst'])
    })

    test('leaves out those seen less than 0.1 times per million words in both spoken and news German', () => {
      expect(
        compoundsOf([
          rare('Kriegsangst', 0, { news_pm: 0.1, sub_pm: 0 }),
          rare('Versagensangst', 1, { news_pm: 0, sub_pm: 0.12 }),
          rare('Höllenangst', 2, { news_pm: 0.06, sub_pm: 0.06 }),
          rare('Heidenangst', 3, {}),
        ]),
      ).toEqual(['Kriegsangst', 'Versagensangst'])
    })

    test('has no compounds when all of them are rarer', () => {
      expect(compoundsOf([rare('Heidenangst', 0, { news_pm: 0.05 })])).toBeUndefined()
    })

    test('a word with one common compound keeps to the common ones', () => {
      expect(compoundsOf([rare('Todesangst', 0, { common: 1, news_pm: 0.6 }), rare('Kriegsangst', 1, { news_pm: 0.4 })])).toEqual(['Todesangst'])
    })
  })

  test("lists the word's parts in order: compound parts, prefixes, suffixes and linking elements, with the part's list word", () => {
    const prepared = preparedWord([angst, hase, angsthase], {
      compound_parts: [
        { form: 'hase', kind: 'compound', lemma: 'Hase', part_word_id: 3073, pos: 'noun', role: 'part', sort: 1, word_id: 7379 },
        { form: 'Angst', kind: 'compound', lemma: 'Angst', part_word_id: 232, pos: 'noun', role: 'part', sort: 0, word_id: 7379 },
      ],
    }, 'Angsthase|noun')
    const abfahrt = preparedWord(
      [word({ article: 'die', display: 'die Abfahrt', gender: 'f', id: 6257, lemma: 'Abfahrt', pos: 'noun', rank: 6257 })],
      {
        compound_parts: [
          { form: 'Ab', kind: 'derivation', lemma: 'ab', role: 'prefix', sort: 0, word_id: 6257 },
          { form: 'fahrt', kind: 'derivation', lemma: 'Fahrt', pos: 'noun', role: 'part', sort: 1, word_id: 6257 },
        ],
      },
      'Abfahrt|noun',
    )

    expect(prepared.wordParts).toEqual([
      { form: 'Angst', kind: 'compound', lemma: 'Angst', partWord: 'Angst|noun', role: 'part', wordType: 'noun' },
      { form: 'hase', kind: 'compound', lemma: 'Hase', partWord: 'Hase|noun', role: 'part', wordType: 'noun' },
    ])
    expect(abfahrt.wordParts).toEqual([
      { form: 'Ab', kind: 'derivation', lemma: 'ab', partWord: null, role: 'prefix', wordType: null },
      { form: 'fahrt', kind: 'derivation', lemma: 'Fahrt', partWord: null, role: 'part', wordType: 'noun' },
    ])
  })
})

describe('prepare: topics', () => {
  const topics = [
    { about: 'emotions, moods, personality', id: 'feelings', name: 'Feelings & character', name_de: 'Gefühle & Charakter', sort: 3 },
    { about: 'food, drinks, meals, cooking, tableware', id: 'food', name: 'Food & drink', name_de: 'Essen & Trinken', sort: 4 },
    { about: null, id: 'family', name: 'Family', name_de: 'Familie', sort: 1 },
  ]

  test("prepares Wörter's topics as topic tags in Wörter's order, keyed by Wörter's topic id", () => {
    const databasePath = createWorterDatabase([angst], { topics })

    expect(prepareBundle({ databasePath, source }).collections['topic-tags']).toEqual([
      { englishDescription: 'Family', englishName: 'Family', importKey: 'family', name: 'Familie', slug: 'familie', sortOrder: 1 },
      {
        englishDescription: 'emotions, moods, personality',
        englishName: 'Feelings & character',
        importKey: 'feelings',
        name: 'Gefühle & Charakter',
        slug: 'gefuehle-charakter',
        sortOrder: 3,
      },
      {
        englishDescription: 'food, drinks, meals, cooking, tableware',
        englishName: 'Food & drink',
        importKey: 'food',
        name: 'Essen & Trinken',
        slug: 'essen-trinken',
        sortOrder: 4,
      },
    ])
  })

  test("gives each word its topics in Wörter's order, by topic id", () => {
    const prepared = preparedWord([angst], {
      topics,
      word_topics: [
        { sort: 1, topic_id: 'family', word_id: 232 },
        { sort: 0, topic_id: 'feelings', word_id: 232 },
      ],
    }, 'Angst|noun')

    expect(prepared.topics).toEqual(['feelings', 'family'])
  })
})
