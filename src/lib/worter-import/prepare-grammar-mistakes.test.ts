// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle, type PrepareOptions } from './prepare'
import { createWorterDatabase, type WorterWordRow } from './test-support/worter-database'
import { insertGrammar } from './test-support/worter-grammar'
import {
  insertMistakeRows,
  type WorterGrammarMistakeRow,
  type WorterGrammarMistakeWordRow,
} from './test-support/worter-mistakes'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const words: WorterWordRow[] = [
  { batch: 1, cefr: 'A1', display: 'schon', id: 57, lemma: 'schon', pos: 'adverb', rank: 57 },
  { batch: 2, cefr: 'A1', display: 'schön', id: 120, lemma: 'schön', pos: 'adjective', rank: 120 },
  { batch: 4, cefr: 'A1', display: 'fast', id: 354, lemma: 'fast', pos: 'adverb', rank: 354 },
]

const topics = [
  { cefr: 'A1', id: 'personal-pronouns', sort: 1, title: 'Personal pronouns' },
  { cefr: 'B1', id: 'relative-clauses', sort: 2, title: 'Relative clauses' },
]

/** Mistakes as Wörter stores them (from the snapshot), out of order. */
const mistakes: WorterGrammarMistakeRow[] = [
  {
    category: 'Leicht zu verwechselnde Wörter',
    correct: null,
    correction: 'schön',
    id: 110,
    learner_relevant: 1,
    message_de: 'Meinten Sie „schön“?',
    message_en: 'In the set phrase ganz schön (pretty, quite) the word is schön, with the umlaut.',
    relevance: 'vocabulary',
    rule_id: 'SCHON_SCHÖN[4]',
    source: 'languagetool',
    title: 'schonen vs. schönen',
    topic_id: null,
    url: 'https://community.languagetool.org/rule/show/SCHON_SCHÖN?lang=de',
    wrong: 'Das ist ganz [schon] teuer.',
  },
  {
    category: 'Wörter',
    correct: 'Ich finde den Tisch schön. Er ist neu.',
    correction: 'Er',
    id: 1088,
    learner_relevant: 1,
    message_de: null,
    message_en: "er, sie, es follow the noun's grammatical gender, not the thing.",
    relevance: 'learner',
    rule_id: 'personal-pronouns:1',
    source: 'worter',
    title: 'es for a masculine thing',
    topic_id: 'personal-pronouns',
    url: null,
    wrong: 'Ich finde den Tisch schön. [Es] ist neu.',
  },
  {
    category: 'Leicht zu verwechselnde Wörter',
    correction: 'fast',
    id: 105,
    learner_relevant: 1,
    message_de: 'Meinten Sie „fast“ (beinahe)?',
    message_en: 'fast (almost) has one s.',
    relevance: 'vocabulary',
    rule_id: 'FASST_FAST[7]',
    title: 'fasst vs. fast',
    url: 'https://community.languagetool.org/rule/show/FASST_FAST?lang=de',
    wrong: 'Da hätte er [fasst] einen Infarkt bekommen.',
  },
  {
    category: 'Grammatik',
    correction: 'umso',
    id: 391,
    learner_relevant: 0,
    message_de: 'Meinten Sie „je … desto“?',
    relevance: 'style',
    rule_id: 'JE_DESTO',
    title: 'je … je',
    topic_id: 'relative-clauses',
    url: 'http://www.spiegel.de/kultur/zwiebelfisch/zwiebelfisch-abc-je-je-desto-umso-a-435248.html',
    wrong: 'Je älter, [je] besser.',
  },
  {
    category: 'Redewendungen',
    correction: 'quer',
    id: 106,
    learner_relevant: 0,
    message_de: 'Meinten Sie „quer“?',
    relevance: 'idiom',
    rule_id: 'KREUZ_UND_QUEER',
    title: 'kreuz und queer (quer)',
    wrong: 'Ich habe kreuz und [queer] gesucht.',
  },
]

const mistakeWords: WorterGrammarMistakeWordRow[] = [
  { mistake_id: 110, role: 'right', word_id: 120 },
  { mistake_id: 110, role: 'confused', word_id: 57 },
  { mistake_id: 105, role: 'right', word_id: 354 },
]

function prepare(
  options: Partial<PrepareOptions> = {},
  rows: { mistakeWords?: WorterGrammarMistakeWordRow[]; mistakes?: WorterGrammarMistakeRow[] } = {},
) {
  const databasePath = createWorterDatabase(words)
  insertGrammar(databasePath, topics)
  insertMistakeRows(databasePath, { mistakeWords, mistakes, ...rows })
  return prepareBundle({ databasePath, source, ...options })
}

describe('prepare: grammar mistakes', () => {
  test("every mistake by Wörter's id, with every field the import keeps", () => {
    const bundle = prepare()
    const prepared = bundle.collections['grammar-mistakes']

    expect(prepared.map((mistake) => mistake.importKey)).toEqual(['105', '106', '110', '391', '1088'])
    expect(prepared.find((mistake) => mistake.importKey === '110')).toEqual({
      category: 'Leicht zu verwechselnde Wörter',
      confusedWords: ['schon|adverb'],
      correct: null,
      correction: 'schön',
      englishMessage: 'In the set phrase ganz schön (pretty, quite) the word is schön, with the umlaut.',
      germanMessage: 'Meinten Sie „schön“?',
      importKey: '110',
      learnerRelevant: true,
      link: 'https://community.languagetool.org/rule/show/SCHON_SCHÖN?lang=de',
      relevance: 'vocabulary',
      rightWords: ['schön|adjective'],
      ruleId: 'SCHON_SCHÖN[4]',
      source: 'languagetool',
      title: 'schonen vs. schönen',
      topic: null,
      wrong: 'Das ist ganz [schon] teuer.',
    })
    expect(prepared.find((mistake) => mistake.importKey === '1088')).toMatchObject({
      confusedWords: [],
      correct: 'Ich finde den Tisch schön. Er ist neu.',
      germanMessage: null,
      link: null,
      rightWords: [],
      source: 'worter',
      topic: 'personal-pronouns',
    })
    expect(bundle.manifest.counts['grammar-mistakes']).toBe(5)
  })

  test('a link that is not https is left out', () => {
    const je = prepare().collections['grammar-mistakes'].find((mistake) => mistake.importKey === '391')

    expect(je).toMatchObject({ learnerRelevant: false, link: null, relevance: 'style' })
  })

  test('an unknown relevance stops prepare', () => {
    expect(() => prepare({}, { mistakes: [{ ...mistakes[0], relevance: 'pedantry' }] })).toThrow(
      /Unknown Wörter mistake relevance "pedantry" for grammar mistake 110/,
    )
  })

  test('an unknown source stops prepare', () => {
    expect(() => prepare({}, { mistakes: [{ ...mistakes[0], source: 'duden' }] })).toThrow(
      /Unknown Wörter mistake source "duden" for grammar mistake 110/,
    )
  })

  test('a topic or word Wörter does not have stops prepare', () => {
    expect(() => prepare({}, { mistakes: [{ ...mistakes[1], topic_id: 'dual' }] })).toThrow(
      /Grammar mistake 1088 belongs to dual, which Wörter has no topic for/,
    )
    expect(() =>
      prepare({}, { mistakeWords: [{ mistake_id: 110, role: 'right', word_id: 999 }] }),
    ).toThrow(/Grammar mistake 110 names word 999, which Wörter does not have/)
  })

  test("a subset keeps the mistakes of its topics and those whose words it all holds", () => {
    const bundle = prepare({ batches: [1, 2], grammarSubset: { cefrLevels: ['A1'], extraTopics: [] } })

    // personal-pronouns' mistake; schön/schon's (both words held); not fast's (batch 4),
    // not relative clauses' (not in the subset), not one with neither.
    expect(bundle.collections['grammar-mistakes'].map((mistake) => mistake.importKey)).toEqual(['110', '1088'])
  })
})
