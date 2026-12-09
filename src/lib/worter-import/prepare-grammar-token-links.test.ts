// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { createWorterDatabase, type WorterConjugationRow, type WorterWordRow } from './test-support/worter-database'
import { insertGrammar } from './test-support/worter-grammar'
import { insertGrammarExamples } from './test-support/worter-grammar-examples'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const words: WorterWordRow[] = [
  { batch: 1, cefr: 'A1', display: 'ich', forms_seen: '["ich"]', id: 3, lemma: 'ich', pos: 'pronoun', rank: 3 },
  { batch: 1, cefr: 'A1', display: 'gehen', forms_seen: '["ging"]', id: 34, lemma: 'gehen', pos: 'verb', rank: 34 },
  { batch: 1, cefr: 'A1', display: 'nach', forms_seen: '["nach"]', id: 60, lemma: 'nach', pos: 'preposition', rank: 60 },
  {
    article: 'das',
    batch: 2,
    cefr: 'A1',
    display: 'das Haus',
    forms_seen: '["hause"]',
    gender: 'n',
    id: 120,
    lemma: 'Haus',
    pos: 'noun',
    rank: 120,
  },
]
const conjugations: WorterConjugationRow[] = [{ form: 'ging', person: 'ich', sort: 6, tense: 'Präteritum', word_id: 34 }]

function prepare() {
  const databasePath = createWorterDatabase(words, { conjugations })
  insertGrammar(databasePath, [{ cefr: 'A1', id: 'perfekt-sein', requires: '[]', sort: 1, summary: 'About it.', title: 'Perfekt' }])
  insertGrammarExamples(databasePath, [
    // Wörter's min_batch: the highest batch of all the sentence's words.
    { de: 'Ich ging nach Hause.', min_batch: 2, sort: 0, topic_id: 'perfekt-sein' },
    { de: 'Ich ging.', min_batch: 5, sort: 1, topic_id: 'perfekt-sein' },
  ])
  return prepareBundle({ databasePath, source })
}

describe('prepare: token links of grammar examples (#31)', () => {
  test("a grammar topic's examples link their words as a word's examples do", () => {
    const bundle = prepare()

    const [homeward] = bundle.collections.examples
    expect(homeward.grammarTopic).toBe('perfekt-sein')
    expect((homeward.tokens ?? []).map((token) => `${homeward.germanSentence.slice(token.start, token.end)}→${token.word}`)).toEqual([
      'Ich→ich|pronoun',
      'ging→gehen|verb',
      'nach→nach|preposition',
      'Hause→Haus|noun',
    ])
  })

  test("the manifest reports their agreement with Wörter's figure apart: all the words' highest batch", () => {
    const report = prepare().manifest.scoreAgreement!

    // No word example here: grammar examples have no own word, so no "other words" figure.
    expect(report.examples).toBe(0)
    expect(report.grammarExamples).toEqual({
      allWordsMaxBatchMatch: 1,
      disagreements: { 'all words’ highest batch higher': 0, 'all words’ highest batch lower': 1 },
      examples: 2,
    })
  })
})
