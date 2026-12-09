// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { seedFixtureDirectory } from '../payload/seed/seedFixtureWords'
import { readBundle } from './bundle-files'
import { readFixtureFormLookup, replayedFormLookup } from './recorded-form-lookup'
import { prepareBundle } from './prepare'
import { scoreAgreement } from './token-links'
import {
  createWorterDatabase,
  type WorterConjugationRow,
  type WorterExampleRow,
  type WorterNounCaseRow,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

/** Words and forms as the Wörter snapshot holds them (trimmed). */
const words: WorterWordRow[] = [
  { batch: 1, cefr: 'A1', display: 'ich', forms_seen: '["ich", "lch", "ichs"]', id: 3, lemma: 'ich', pos: 'pronoun', rank: 3 },
  { batch: 1, cefr: 'A1', display: 'er', forms_seen: '["er"]', id: 9, lemma: 'er', pos: 'pronoun', rank: 9 },
  {
    batch: 1,
    cefr: 'A1',
    display: 'gehen',
    forms_seen: '["geht", "gehen", "geh", "gehe", "ging", "gehst", "gegangen", "gingen"]',
    id: 34,
    lemma: 'gehen',
    partizip2: 'gegangen',
    pos: 'verb',
    praeteritum: 'ging',
    present_3sg: 'geht',
    rank: 34,
  },
  { batch: 1, cefr: 'A1', display: 'nach', forms_seen: '["nach"]', id: 60, lemma: 'nach', pos: 'preposition', rank: 60 },
  {
    article: 'das',
    batch: 2,
    cefr: 'A1',
    display: 'das Haus',
    forms_seen: '["haus", "hause", "häuser", "hauses", "häusern"]',
    gender: 'n',
    id: 120,
    lemma: 'Haus',
    plural: 'die Häuser',
    pos: 'noun',
    rank: 120,
  },
  {
    batch: 3,
    cefr: 'A1',
    display: 'anfangen',
    forms_seen: '["anfangen", "angefangen", "fangen", "fängt", "fing", "anfing", "anfängt"]',
    id: 295,
    lemma: 'anfangen',
    pos: 'verb',
    present_3sg: 'fängt an',
    rank: 295,
    separable: 1,
  },
  {
    batch: 20,
    cefr: 'A2',
    display: 'der Süden',
    forms_seen: '["süden"]',
    gender: 'm',
    id: 1972,
    lemma: 'Süden',
    pos: 'noun',
    rank: 1972,
  },
]

const conjugations: WorterConjugationRow[] = [
  { form: 'gehe', person: 'ich', sort: 0, tense: 'Präsens', word_id: 34 },
  { form: 'geht', person: 'er/sie/es', sort: 2, tense: 'Präsens', word_id: 34 },
  { form: 'ging', person: 'ich', sort: 6, tense: 'Präteritum', word_id: 34 },
  { form: 'bin gegangen', person: 'ich', sort: 12, tense: 'Perfekt', word_id: 34 },
  { form: 'fange an', person: 'ich', sort: 0, tense: 'Präsens', word_id: 295 },
  { form: 'fängt an', person: 'er/sie/es', sort: 2, tense: 'Präsens', word_id: 295 },
]

const nounCases: WorterNounCaseRow[] = [
  { case: 'Nominativ', form: 'das Haus', number: 'Singular', sort: 0, word_id: 120 },
  { case: 'Dativ', form: 'dem Haus / dem Hause', number: 'Singular', sort: 2, word_id: 120 },
  { case: 'Nominativ', form: 'der Süden', number: 'Singular', sort: 0, word_id: 1972 },
]

/** Examples with Wörter's stored i+1 scores, as in the snapshot. */
const examples: WorterExampleRow[] = [
  { de: 'Ich ging nach Hause.', id: 1, max_batch: 2, sort: 0, unknown: 0, word_id: 34 },
  // Wörter knows Tom as a name; the linker counts him as a word the list lacks.
  { de: 'Tom geht nach Süden.', id: 2, max_batch: 20, sort: 1, unknown: 0, word_id: 34 },
  { de: 'Er fängt nach Hause an.', id: 3, max_batch: 2, sort: 0, unknown: 0, word_id: 295 },
  // Wörter's lemmatiser read this one differently.
  { de: 'Er geht.', id: 4, max_batch: 5, sort: 2, unknown: 0, word_id: 34 },
]

function prepare(options: { batches?: number[] } = {}) {
  const databasePath = createWorterDatabase(words, { conjugations, examples, noun_cases: nounCases })
  return prepareBundle({ databasePath, source, ...options })
}

/** An example's tokens as `text→import key` (`text→?` for none). */
function tokensOf(bundle: ReturnType<typeof prepare>, sentence: string): string[] {
  const example = bundle.collections.examples.find((candidate) => candidate.germanSentence === sentence)!
  return (example.tokens ?? []).map((token) => `${sentence.slice(token.start, token.end)}→${token.word ?? '?'}`)
}

describe('prepare: token links', () => {
  test("each word carries the forms Wörter saw in its corpora (a measured figure)", () => {
    const bundle = prepare()
    const word = (importKey: string) => bundle.collections.words.find((candidate) => candidate.importKey === importKey)

    expect(word('ich|pronoun')?.formsSeen).toEqual(['ich', 'lch', 'ichs'])
    expect(word('Haus|noun')?.formsSeen).toEqual(['haus', 'hause', 'häuser', 'hauses', 'häusern'])
  })

  test("every example's words are linked to their list words by import key, with their spans", () => {
    const bundle = prepare()

    expect(tokensOf(bundle, 'Ich ging nach Hause.')).toEqual([
      'Ich→ich|pronoun',
      'ging→gehen|verb',
      'nach→nach|preposition',
      'Hause→Haus|noun',
    ])
    expect(tokensOf(bundle, 'Er fängt nach Hause an.')).toEqual([
      'Er→er|pronoun',
      'fängt→anfangen|verb',
      'nach→nach|preposition',
      'Hause→Haus|noun',
      'an→anfangen|verb',
    ])
    expect(tokensOf(bundle, 'Tom geht nach Süden.')).toEqual([
      'Tom→?',
      'geht→gehen|verb',
      'nach→nach|preposition',
      'Süden→Süden|noun',
    ])
    expect(bundle.collections.examples[0].tokens?.[1]).toEqual({ end: 8, start: 4, word: 'gehen|verb' })
  })

  test('a subset links to every Wörter word, not only to the words it keeps', () => {
    const bundle = prepare({ batches: [1] })

    expect(bundle.collections.words.map((word) => word.importKey)).not.toContain('Süden|noun')
    expect(tokensOf(bundle, 'Tom geht nach Süden.')).toContain('Süden→Süden|noun')
  })

  test("Wörter's stored i+1 scores are kept; the manifest reports the linker's agreement with them", () => {
    const bundle = prepare()
    const report = bundle.manifest.scoreAgreement!
    console.info(
      `Token linker on the prepare fixture: ${report.bothMatch} of ${report.examples} examples score as Wörter does`,
      report,
    )

    expect(bundle.collections.examples.map((example) => [example.otherWordsMaxBatch, example.unknownWords])).toEqual([
      [2, 0],
      [20, 0],
      [5, 0],
      [2, 0],
    ])
    expect(report).toEqual({
      bothMatch: 2,
      disagreements: {
        'other words’ highest batch higher': 0,
        'other words’ highest batch lower': 1,
        'unknown words fewer': 0,
        'unknown words more': 1,
      },
      examples: 4,
      grammarExamples: {
        allWordsMaxBatchMatch: 0,
        disagreements: { 'all words’ highest batch higher': 0, 'all words’ highest batch lower': 0 },
        examples: 0,
      },
      otherWordsMaxBatchMatch: 3,
      unknownWordsMatch: 3,
    })
  })

  test("the current linker's agreement with Wörter's i+1 scores on the seed fixture's examples", () => {
    const { collections, manifest } = readBundle(seedFixtureDirectory)
    // Computed here, not read from the manifest: the linker runs over the fixture's sentences
    // with the slice of Wörter's form lookup they ask for, recorded when the fixture was made.
    const report = scoreAgreement(collections.examples, replayedFormLookup(readFixtureFormLookup()))
    const share = (count: number) => `${((100 * count) / report.examples).toFixed(1)} %`
    console.info(
      `Token linker on the seed fixture (${report.examples} examples): both scores as Wörter's ${share(report.bothMatch)}, ` +
        `other words' highest batch ${share(report.otherWordsMaxBatchMatch)}, unknown words ${share(report.unknownWordsMatch)}`,
      report.disagreements,
    )

    const grammar = report.grammarExamples!
    console.info(
      `… and on its grammar examples (${grammar.examples}): all words' highest batch as Wörter's ` +
        `${((100 * grammar.allWordsMaxBatchMatch) / grammar.examples).toFixed(1)} %`,
      grammar.disagreements,
    )

    const grammarExamples = collections.examples.filter((example) => example.grammarTopic)
    expect(report.examples).toBe(collections.examples.length - grammarExamples.length)
    expect(grammar.examples).toBe(grammarExamples.length)
    expect(grammarExamples.length).toBeGreaterThan(0)
    expect(collections.examples.every((example) => (example.tokens ?? []).length > 0)).toBe(true)
    // Prepared on every Wörter word; Wörter's lemmatiser and names list explain the rest (see the log).
    expect(report.bothMatch / report.examples).toBeGreaterThan(0.9)
    // Grammar examples agree less (85.6 %): Wörter's min_batch counts a name (Tom) as batch 3 and a
    // split separable verb as its simple verb (gibst … auf: geben, 1; the linker: aufgeben, 7).
    expect(grammar.allWordsMaxBatchMatch / grammar.examples).toBeGreaterThan(0.8)
    // The fixture was made with this linker: after a linker change, make it again (`pnpm import:worter:fixture`).
    expect(report).toEqual(manifest.scoreAgreement)
  })
})
