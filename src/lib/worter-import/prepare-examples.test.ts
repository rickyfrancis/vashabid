// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { prepareBundle } from './prepare'
import {
  createWorterDatabase,
  type WorterExampleRow,
  type WorterSenseRow,
  type WorterWordRow,
} from './test-support/worter-database'

const source = { sha256: 'a'.repeat(64), version: 'db-test' }

const gehen: WorterWordRow = {
  batch: 1,
  cefr: 'A1',
  display: 'gehen',
  english: '["go", "walk"]',
  id: 34,
  lemma: 'gehen',
  pos: 'verb',
  rank: 34,
}
const stift: WorterWordRow = {
  article: 'der',
  batch: 50,
  cefr: 'B1',
  display: 'der Stift',
  english: '["pen"]',
  gender: 'm',
  id: 4900,
  lemma: 'Stift',
  pos: 'noun',
  rank: 4900,
}

/** Two of gehen's senses (`sort` out of id order). */
const gehenSenses: WorterSenseRow[] = [
  { definition_de: 'sich zu Fuß fortbewegen', id: 266, sort: 0, source_sense: '1', word_id: 34 },
  { definition_de: 'funktionieren', id: 293, sort: 1, source_sense: '9', word_id: 34 },
]

/** gehen's examples as Wörter stores them, out of `sort` order. */
const gehenExamples: WorterExampleRow[] = [
  {
    audio_attribution_url: 'https://tatoeba.org/user/profile/someone',
    audio_by: 'someone',
    audio_license: 'CC BY 4.0',
    audio_url: 'https://tatoeba.org/audio/download/745993',
    de: 'Ich gehe nicht.',
    en: "I'm not going.",
    id: 501,
    max_batch: 1,
    sense_id: 266,
    sort: 0,
    source: 'tatoeba',
    source_id: 745993,
    unknown: 0,
    word_id: 34,
  },
  {
    date: '2024-06-20',
    de: 'Warum ist das so, und wie geht das?',
    id: 515,
    max_batch: 1,
    sort: 3,
    source: 'leipzig-news',
    source_url: 'https://www.derstandard.at/story/3000000225044',
    unknown: 0,
    word_id: 34,
  },
  {
    de: 'Der Kaffeeautomat geht nicht.',
    en: "The coffee dispenser doesn't work.",
    id: 508,
    max_batch: 1,
    sense_id: 293,
    sort: 1,
    source: 'wiktionary-en',
    unknown: 1,
    word_id: 34,
  },
  {
    de: 'Ich geh nach Hause.',
    en: "I'm going home.",
    id: 510,
    max_batch: 2,
    sort: 2,
    source: 'opensubtitles',
    unknown: 0,
    word_id: 34,
  },
]

function prepareExamples(
  examples: readonly WorterExampleRow[],
  { senses = gehenSenses, words = [gehen, stift] }: { senses?: WorterSenseRow[]; words?: WorterWordRow[] } = {},
) {
  const databasePath = createWorterDatabase(words, { senses, examples })
  return prepareBundle({ databasePath, source }).collections.examples
}

describe('prepare: examples', () => {
  test("a word's examples in Wörter's order, with every field the import keeps", () => {
    const examples = prepareExamples(gehenExamples)

    expect(examples.map((example) => example.germanSentence)).toEqual([
      'Ich gehe nicht.',
      'Der Kaffeeautomat geht nicht.',
      'Ich geh nach Hause.',
      'Warum ist das so, und wie geht das?',
    ])
    expect(examples[0]).toEqual({
      allWordsMaxBatch: null,
      englishTranslation: "I'm not going.",
      germanSentence: 'Ich gehe nicht.',
      grammarTopic: null,
      grammarTopics: [],
      importKey: 'gehen|verb|learner-sentence|Ich gehe nicht.',
      kind: 'learner-sentence',
      meaningId: expect.stringMatching(/^[0-9a-f]{16}$/),
      newsArticleUrl: null,
      newsDate: null,
      order: 0,
      otherWordsMaxBatch: 1,
      recordingAttributionUrl: 'https://tatoeba.org/user/profile/someone',
      recordingLicense: 'CC BY 4.0',
      recordingSpeaker: 'someone',
      recordingUrl: 'https://tatoeba.org/audio/download/745993',
      tokens: [
        { end: 3, start: 0, word: null },
        { end: 8, start: 4, word: null },
        { end: 14, start: 9, word: null },
      ],
      unknownWords: 0,
      word: 'gehen|verb',
    })
  })

  test('the example kind follows the Wörter source; the source itself is not kept', () => {
    const sources = ['tatoeba', 'wiktionary', 'wiktionary-en', 'verbformen', 'opensubtitles', 'leipzig-news']
    const examples = prepareExamples(
      sources.map((exampleSource, index) => ({
        de: `Satz ${index}.`,
        id: 600 + index,
        sort: index,
        source: exampleSource,
        word_id: 34,
      })),
    )

    expect(examples.map((example) => example.kind)).toEqual([
      'learner-sentence',
      'dictionary-example',
      'dictionary-example',
      'dictionary-example',
      'film-tv-line',
      'news-sentence',
    ])
    expect(JSON.stringify(examples)).not.toMatch(/tatoeba|wiktionary|verbformen|opensubtitles|leipzig/)
  })

  test('an unknown Wörter source stops prepare', () => {
    expect(() =>
      prepareExamples([{ de: 'Ich gehe.', id: 700, sort: 0, source: 'reddit', word_id: 34 }]),
    ).toThrow('Unknown Wörter example source "reddit" for an example of gehen')
  })

  test('a news sentence keeps its article link and date; no other kind has them', () => {
    const examples = prepareExamples([
      ...gehenExamples,
      {
        date: '2024-01-01',
        de: 'Ein Satz mit Link.',
        id: 520,
        sort: 4,
        source: 'tatoeba',
        source_url: 'https://tatoeba.org/sentences/show/1',
        word_id: 34,
      },
    ])
    const news = examples.find((example) => example.kind === 'news-sentence')
    const learner = examples.find((example) => example.germanSentence === 'Ein Satz mit Link.')

    expect(news).toMatchObject({
      englishTranslation: null,
      newsArticleUrl: 'https://www.derstandard.at/story/3000000225044',
      newsDate: '2024-06-20',
    })
    expect(learner).toMatchObject({ newsArticleUrl: null, newsDate: null })
  })

  test("an example points at its meaning's meaning id; one without a sense has none", () => {
    const bundle = prepareBundle({
      databasePath: createWorterDatabase([gehen, stift], { senses: gehenSenses, examples: gehenExamples }),
      source,
    })
    const [walk, work] = bundle.collections.words.find((word) => word.importKey === 'gehen|verb')!.meanings!
    const meaningOf = (sentence: string) =>
      bundle.collections.examples.find((example) => example.germanSentence === sentence)?.meaningId

    expect(meaningOf('Ich gehe nicht.')).toBe(walk.meaningId)
    expect(meaningOf('Der Kaffeeautomat geht nicht.')).toBe(work.meaningId)
    expect(meaningOf('Ich geh nach Hause.')).toBeNull()
  })

  describe("a recording's credit (#54)", () => {
    const recorded = (credit: Partial<WorterExampleRow>): WorterExampleRow => ({
      audio_by: 'gretelen',
      audio_license: 'CC BY-NC 4.0',
      audio_url: 'https://tatoeba.org/audio/download/1',
      de: 'Ich gehe.',
      id: 701,
      sort: 0,
      source: 'tatoeba',
      word_id: 34,
      ...credit,
    })

    /** Prepared together, once, and found again by their sentence. */
    const creditsOf = (credits: Record<string, Partial<WorterExampleRow>>) => {
      const examples = prepareExamples(
        Object.entries(credits).map(([de, credit], index) => recorded({ ...credit, de, id: 701 + index, sort: index })),
      )
      return (sentence: string) => examples.find((example) => example.germanSentence === sentence)
    }

    test("without an attribution link in Wörter, the link is the speaker's Tatoeba profile, URL-encoded", () => {
      const credit = creditsOf({
        'Er geht.': { audio_attribution_url: ' ', audio_by: ' Jörg / 2 ' },
        'Ich gehe.': { audio_attribution_url: null },
        // A link that is not https counts as missing.
        'Wir gehen.': { audio_attribution_url: 'javascript:alert(1)' },
      })

      expect(credit('Ich gehe.')).toMatchObject({
        recordingAttributionUrl: 'https://tatoeba.org/en/user/profile/gretelen',
        recordingLicense: 'CC BY-NC 4.0',
        recordingSpeaker: 'gretelen',
      })
      expect(credit('Er geht.')).toMatchObject({
        recordingAttributionUrl: 'https://tatoeba.org/en/user/profile/J%C3%B6rg%20%2F%202',
        recordingSpeaker: 'Jörg / 2',
      })
      expect(credit('Wir gehen.')?.recordingAttributionUrl).toBe('https://tatoeba.org/en/user/profile/gretelen')
    })

    test('an example without a recording has no credit, and a recording without a speaker no link', () => {
      const credit = creditsOf({
        'Er geht.': { audio_by: null, audio_license: null },
        'Ich gehe.': { audio_url: null },
      })

      const none = { recordingAttributionUrl: null, recordingLicense: null, recordingSpeaker: null }
      expect(credit('Ich gehe.')).toMatchObject({ ...none, recordingUrl: null })
      expect(credit('Er geht.')).toMatchObject(none)
    })
  })

  test("only the chosen words' examples, and the manifest counts them", () => {
    const databasePath = createWorterDatabase([gehen, stift], {
      senses: gehenSenses,
      examples: [
        ...gehenExamples,
        { de: 'Der Stift ist leer.', en: 'The pen is empty.', id: 900, sort: 0, word_id: 4900 },
      ],
    })

    const subset = prepareBundle({ batches: [1], databasePath, source })
    const all = prepareBundle({ databasePath, source })

    expect(subset.collections.examples.map((example) => example.word)).toEqual(
      Array(4).fill('gehen|verb'),
    )
    expect(subset.manifest.counts.examples).toBe(4)
    expect(all.collections.examples.at(-1)).toMatchObject({
      importKey: 'Stift|noun|learner-sentence|Der Stift ist leer.',
      word: 'Stift|noun',
    })
    expect(all.manifest.counts.examples).toBe(5)
  })

  test("an example's import key is its word's, its kind and its German sentence, whatever else the word has", () => {
    // Wörter has one such pair: "Es kann nur einen Sieger geben." as a learner and a news sentence.
    const learner: WorterExampleRow = { de: 'Ich gehe nicht.', id: 801, sort: 0, source: 'tatoeba', word_id: 34 }
    const news: WorterExampleRow = { de: 'Ich gehe nicht.', id: 802, sort: 1, source: 'leipzig-news', word_id: 34 }
    const keys = (rows: WorterExampleRow[]) => prepareExamples(rows).map((example) => example.importKey)

    expect(keys([learner, news])).toEqual([
      'gehen|verb|learner-sentence|Ich gehe nicht.',
      'gehen|verb|news-sentence|Ich gehe nicht.',
    ])
    // The same keys in the other order, and with either sentence alone: a re-import keeps each document.
    expect(keys([{ ...learner, sort: 1 }, { ...news, sort: 0 }])).toEqual([
      'gehen|verb|news-sentence|Ich gehe nicht.',
      'gehen|verb|learner-sentence|Ich gehe nicht.',
    ])
    expect(keys([news])).toEqual(['gehen|verb|news-sentence|Ich gehe nicht.'])
    expect(keys([learner])).toEqual(['gehen|verb|learner-sentence|Ich gehe nicht.'])
  }, 30_000) // Four prepares: seconds under a parallel run on a shared machine, not a speed check

  test('the same sentence twice for one word with one kind stops prepare', () => {
    expect(() =>
      prepareExamples([
        { de: 'Ich gehe nicht.', id: 801, sort: 0, source: 'tatoeba', word_id: 34 },
        { de: ' Ich gehe nicht. ', id: 802, sort: 1, source: 'tatoeba', word_id: 34 },
      ]),
    ).toThrow('gehen has the example "Ich gehe nicht." twice')
  })
})
