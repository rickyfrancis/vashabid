// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import { createWorterDatabase } from './test-support/worter-database'
import { insertGrammar, type WorterGrammarTopicRow } from './test-support/worter-grammar'
import {
  insertGrammarExamples,
  type WorterExampleGrammarRow,
  type WorterGrammarExampleRow,
} from './test-support/worter-grammar-examples'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const topic = (id: string, sort: number, requires = '[]'): WorterGrammarTopicRow => ({
  cefr: 'A1',
  id,
  requires,
  sort,
  summary: `About ${id}.`,
  title: id,
})

const nounGender = topic('noun-gender', 1)
const accusative = topic('accusative', 14, '["noun-gender"]')
const genitive = topic('genitive', 40)

/** noun-gender's examples as Wörter stores them, out of `sort` order. */
const nounGenderExamples: WorterGrammarExampleRow[] = [
  {
    de: 'Hast du die Familie Jackson gekannt?',
    en: 'Did you know the Jackson family?',
    min_batch: 3,
    sort: 1,
    source_id: 12438152,
    topic_id: 'noun-gender',
  },
  {
    audio_attribution_url: 'https://tatoeba.org/user/profile/gretelen',
    audio_by: 'gretelen',
    audio_license: 'CC BY-NC 4.0',
    audio_url: 'https://tatoeba.org/audio/download/68679',
    de: ' Wer ist das Mädchen da? ',
    en: "Who's that girl?",
    min_batch: 3,
    sort: 0,
    source_id: 1278868,
    topic_id: 'noun-gender',
  },
]

function grammarDatabase(
  examples: readonly WorterGrammarExampleRow[],
  topics: readonly WorterGrammarTopicRow[] = [nounGender, accusative, genitive],
): string {
  const databasePath = createWorterDatabase([])
  insertGrammar(databasePath, topics)
  insertGrammarExamples(databasePath, examples)
  return databasePath
}

function prepareExamples(databasePath: string, options: Partial<Parameters<typeof prepareBundle>[0]> = {}) {
  return prepareBundle({ databasePath, source, ...options }).collections.examples
}

describe('prepare: grammar examples', () => {
  test("a topic's examples become examples owned by the topic, in Wörter's order, with every field the import keeps", () => {
    const examples = prepareExamples(grammarDatabase(nounGenderExamples))

    expect(examples).toEqual([
      {
        allWordsMaxBatch: 3,
        englishTranslation: "Who's that girl?",
        germanSentence: 'Wer ist das Mädchen da?',
        grammarTopic: 'noun-gender',
        grammarTopics: ['noun-gender'],
        importKey: 'noun-gender|Wer ist das Mädchen da?',
        kind: 'learner-sentence',
        meaningId: null,
        newsArticleUrl: null,
        newsDate: null,
        order: 0,
        otherWordsMaxBatch: null,
        recordingAttributionUrl: 'https://tatoeba.org/user/profile/gretelen',
        recordingLicense: 'CC BY-NC 4.0',
        recordingSpeaker: 'gretelen',
        recordingUrl: 'https://tatoeba.org/audio/download/68679',
        // Linked as word examples are (#24); this database has no words.
        tokens: [
          { end: 3, start: 0, word: null },
          { end: 7, start: 4, word: null },
          { end: 11, start: 8, word: null },
          { end: 19, start: 12, word: null },
          { end: 22, start: 20, word: null },
        ],
        unknownWords: null,
        word: null,
      },
      expect.objectContaining({
        germanSentence: 'Hast du die Familie Jackson gekannt?',
        importKey: 'noun-gender|Hast du die Familie Jackson gekannt?',
        order: 1,
        recordingAttributionUrl: null,
        recordingLicense: null,
        recordingSpeaker: null,
        recordingUrl: null,
      }),
    ])
  })

  test("without an attribution link in Wörter, a recording's link is the speaker's Tatoeba profile (#54)", () => {
    const [recorded] = prepareExamples(
      grammarDatabase(nounGenderExamples.map((example) => ({ ...example, audio_attribution_url: null }))),
    )

    expect(recorded.recordingAttributionUrl).toBe('https://tatoeba.org/en/user/profile/gretelen')
  })

  test('the source and the source sentence id never reach the bundle', () => {
    const json = JSON.stringify(prepareExamples(grammarDatabase(nounGenderExamples)))

    expect(json).not.toMatch(/1278868|12438152|"tatoeba"/)
  })

  test("only the chosen topics' examples (a topic and its prerequisites), and the manifest counts them", () => {
    const databasePath = grammarDatabase([
      ...nounGenderExamples,
      { de: 'Ich sehe den Hund.', en: 'I see the dog.', sort: 0, topic_id: 'accusative' },
      { de: 'Das Auto meines Vaters.', sort: 0, topic_id: 'genitive' },
    ])

    const subset = prepareBundle({ databasePath, grammarSubset: { cefrLevels: [], extraTopics: ['accusative'] }, source })
    const all = prepareBundle({ databasePath, source })

    expect(subset.collections.examples.map((example) => example.grammarTopic)).toEqual([
      'noun-gender',
      'noun-gender',
      'accusative',
    ])
    expect(subset.manifest.counts.examples).toBe(3)
    expect(all.collections.examples.map((example) => example.grammarTopic)).toEqual([
      'noun-gender',
      'noun-gender',
      'accusative',
      'genitive',
    ])
    expect(all.manifest.counts.examples).toBe(4)
  })

  test('an unknown Wörter source stops prepare', () => {
    expect(() =>
      prepareExamples(grammarDatabase([{ de: 'Ich gehe.', sort: 0, source: 'reddit', topic_id: 'noun-gender' }])),
    ).toThrow('Unknown Wörter example source "reddit" for an example of the grammar topic noun-gender')
  })

  test('an example of a topic Wörter has no topic for stops prepare', () => {
    expect(() =>
      prepareExamples(grammarDatabase([{ de: 'Ich gehe.', sort: 0, topic_id: 'subjunctive-iii' }])),
    ).toThrow('A grammar example of subjunctive-iii, which Wörter has no topic for')
  })

  test('the same sentence twice for one topic stops prepare; one sentence in two topics is two examples', () => {
    expect(() =>
      prepareExamples(
        grammarDatabase([
          { de: 'Ich gehe.', sort: 0, topic_id: 'noun-gender' },
          { de: ' Ich gehe. ', sort: 1, topic_id: 'noun-gender' },
        ]),
      ),
    ).toThrow('The grammar topic noun-gender has the example "Ich gehe." twice')

    const examples = prepareExamples(
      grammarDatabase([
        { de: 'Ich gehe.', sort: 0, topic_id: 'noun-gender' },
        { de: 'Ich gehe.', sort: 0, topic_id: 'accusative' },
      ]),
    )
    expect(examples.map((example) => example.importKey)).toEqual(['noun-gender|Ich gehe.', 'accusative|Ich gehe.'])
  })
})

describe('prepare: grammar in this sentence', () => {
  const gehen = { batch: 1, cefr: 'A1', display: 'gehen', id: 34, lemma: 'gehen', pos: 'verb', rank: 34 }
  const stift = { batch: 50, cefr: 'B1', display: 'der Stift', id: 4900, lemma: 'Stift', pos: 'noun', rank: 4900 }

  function labelledDatabase(labels: readonly WorterExampleGrammarRow[]): string {
    const databasePath = createWorterDatabase([gehen, stift], {
      examples: [
        { de: 'Ich gehe nicht.', id: 501, sort: 0, word_id: 34 },
        { de: 'Ich sehe den Stift.', id: 502, sort: 1, word_id: 34 },
        { de: 'Der Stift ist leer.', id: 900, sort: 0, word_id: 4900 },
      ],
    })
    insertGrammar(databasePath, [nounGender, accusative, genitive])
    insertGrammarExamples(databasePath, [], labels)
    return databasePath
  }

  const topicsOf = (examples: ReturnType<typeof prepareExamples>) =>
    Object.fromEntries(
      examples.filter((example) => example.word).map((example) => [example.germanSentence, example.grammarTopics]),
    )

  test("each word example carries the grammar topics Wörter finds in it, in learning order, each once", () => {
    const examples = prepareExamples(
      labelledDatabase([
        { example_id: 502, topic_id: 'accusative' },
        { example_id: 502, topic_id: 'noun-gender' },
        { example_id: 502, topic_id: 'accusative' },
        { example_id: 900, topic_id: 'genitive' },
      ]),
    )

    expect(topicsOf(examples)).toEqual({
      'Der Stift ist leer.': ['genitive'],
      'Ich gehe nicht.': [],
      'Ich sehe den Stift.': ['noun-gender', 'accusative'],
    })
  })

  test("a subset keeps every label, as the full import does (load leaves out the topics it has not stored)", () => {
    const examples = prepareExamples(
      labelledDatabase([
        { example_id: 502, topic_id: 'accusative' },
        { example_id: 502, topic_id: 'noun-gender' },
        { example_id: 900, topic_id: 'genitive' },
      ]),
      { grammarSubset: { cefrLevels: [], extraTopics: ['noun-gender'] } },
    )

    expect(topicsOf(examples)).toEqual({
      'Der Stift ist leer.': ['genitive'],
      'Ich gehe nicht.': [],
      'Ich sehe den Stift.': ['noun-gender', 'accusative'],
    })
  })

  test('a label naming a topic Wörter has no topic for stops prepare', () => {
    expect(() => prepareExamples(labelledDatabase([{ example_id: 502, topic_id: 'subjunctive-iii' }]))).toThrow(
      'An example (Wörter id 502) is labelled with subjunctive-iii, which Wörter has no topic for',
    )
  })
})
