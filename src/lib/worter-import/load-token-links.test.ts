// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import type { PreparedGrammarTopic } from './grammar-topics'
import type { PreparedExample } from './examples'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

function word(lemma: string, wordType: PreparedWord['wordType'], rank: number, formsSeen: string[]): PreparedWord {
  return {
    batch: Math.ceil(rank / 100),
    cefrEstimated: false,
    cefrLevel: 'A1',
    englishTerms: [],
    formsSeen,
    gender: null,
    headword: lemma,
    importKey: `${lemma}|${wordType}`,
    lemma,
    measures: noWordMeasures,
    rank,
    slug: lemma,
    usageLabels: [],
    wordType,
  }
}

const ich = word('ich', 'pronoun', 3, ['ich', 'lch', 'ichs'])
const gehen = word('gehen', 'verb', 34, ['geht', 'gehen', 'ging'])

/** "Ich ging heim." with *heim* linked to a word the bundle does not hold (a subset). */
const example: PreparedExample = {
  englishTranslation: 'I went home.',
  germanSentence: 'Ich ging heim.',
  importKey: 'gehen|verb|learner-sentence|Ich ging heim.',
  kind: 'learner-sentence',
  meaningId: null,
  newsArticleUrl: null,
  newsDate: null,
  order: 0,
  otherWordsMaxBatch: 1,
  recordingUrl: null,
  tokens: [
    { end: 3, start: 0, word: 'ich|pronoun' },
    { end: 8, start: 4, word: 'gehen|verb' },
    { end: 13, start: 9, word: 'heim|adverb' },
  ],
  unknownWords: 0,
  word: 'gehen|verb',
}

const now = () => new Date('2026-12-09T10:00:00.000Z')

function stored(fake: ReturnType<typeof createFakePayload>, collection: string, importKey: string) {
  const doc = fake.docs(collection).find((candidate) => candidate.importKey === importKey)
  if (!doc) throw new Error(`No stored ${collection} ${importKey}`)
  return doc
}

function exampleCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'examples')
}

describe('load: token links', () => {
  test("each example stores its token links with the stored id of each linked word; a word not loaded links to none", async () => {
    const fake = createFakePayload({}, { versioned: ['words', 'examples'] })

    await loadBundle(fake.payload, preparedBundle({ examples: [example], words: [ich, gehen] }), { now })

    const ichID = stored(fake, 'words', 'ich|pronoun').id
    const gehenID = stored(fake, 'words', 'gehen|verb').id
    expect(stored(fake, 'examples', example.importKey)).toMatchObject({
      importFingerprintFields: expect.arrayContaining(['tokenLinks']),
      tokenLinks: [
        { end: 3, start: 0, word: ichID },
        { end: 8, start: 4, word: gehenID },
        { end: 13, start: 9, word: null },
      ],
    })
  })

  test("a grammar topic's example (#31) stores its token links the same way", async () => {
    const perfekt: PreparedGrammarTopic = {
      category: 'Tenses',
      cefrLevel: 'A1',
      conversionWarnings: [],
      englishTitle: 'Perfekt',
      explanations: [richTextParagraphs('About the Perfekt.')],
      firstBatch: 1,
      importKey: 'perfekt-sein',
      links: [],
      name: 'Perfekt',
      order: 1,
      prerequisites: [],
      rule: null,
      sentenceShare: null,
      slug: 'perfekt-sein',
      summary: 'About the Perfekt.',
    }
    const grammarExample: PreparedExample = {
      ...example,
      allWordsMaxBatch: 1,
      grammarTopic: 'perfekt-sein',
      grammarTopics: ['perfekt-sein'],
      importKey: 'perfekt-sein|Ich ging heim.',
      otherWordsMaxBatch: null,
      unknownWords: null,
      word: null,
    }
    const fake = createFakePayload({}, { versioned: ['words', 'grammar-topics', 'examples'] })

    await loadBundle(
      fake.payload,
      preparedBundle({ examples: [grammarExample], 'grammar-topics': [perfekt], words: [ich, gehen] }),
      { now },
    )

    expect(stored(fake, 'examples', grammarExample.importKey)).toMatchObject({
      grammarTopic: stored(fake, 'grammar-topics', 'perfekt-sein').id,
      tokenLinks: [
        { end: 3, start: 0, word: stored(fake, 'words', 'ich|pronoun').id },
        { end: 8, start: 4, word: stored(fake, 'words', 'gehen|verb').id },
        { end: 13, start: 9, word: null },
      ],
    })
  })

  test("each word stores Wörter's forms seen", async () => {
    const fake = createFakePayload({}, { versioned: ['words', 'examples'] })

    await loadBundle(fake.payload, preparedBundle({ words: [ich] }), { now })

    expect(stored(fake, 'words', 'ich|pronoun')).toMatchObject({
      formsSeen: ['ich', 'lch', 'ichs'],
      importFingerprintFields: expect.arrayContaining(['formsSeen']),
    })
  })

  test('a repeat import leaves the linked examples untouched', async () => {
    const fake = createFakePayload({}, { versioned: ['words', 'examples'] })
    const bundle = preparedBundle({ examples: [example], words: [ich, gehen] })
    await loadBundle(fake.payload, bundle, { now })
    fake.spies.update.mockClear()

    const { importRun } = await loadBundle(fake.payload, bundle, { now })

    expect(exampleCounts(importRun)).toMatchObject({ created: 0, untouched: 1, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('a subset (the seed fixture) over a full import links the words the database holds, so it leaves the examples untouched', async () => {
    const heim = word('heim', 'adverb', 900, ['heim'])
    const fake = createFakePayload({}, { versioned: ['words', 'examples'] })
    await loadBundle(fake.payload, preparedBundle({ examples: [example], words: [ich, gehen, heim] }), { now })
    const heimID = stored(fake, 'words', 'heim|adverb').id
    fake.spies.update.mockClear()

    // The seed fixture holds gehen and ich, not heim; prepare links heim all the same.
    const subset = preparedBundle({ examples: [example], words: [ich, gehen] })
    subset.manifest.subset = true
    const { importRun } = await loadBundle(fake.payload, subset, { now })

    expect(exampleCounts(importRun)).toMatchObject({ untouched: 1, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
    expect(stored(fake, 'examples', example.importKey).tokenLinks).toContainEqual(
      expect.objectContaining({ start: 9, word: heimID }),
    )
  })

  test('an example stored before token links gets them as an ordinary update, not as a conflict', async () => {
    const fake = createFakePayload({}, { versioned: ['words', 'examples'] })
    const { tokens, ...withoutTokens } = example
    void tokens
    await loadBundle(
      fake.payload,
      preparedBundle({ examples: [withoutTokens as PreparedExample], words: [ich, gehen] }),
      { now },
    )

    const { importRun } = await loadBundle(fake.payload, preparedBundle({ examples: [example], words: [ich, gehen] }), {
      now,
    })

    expect(exampleCounts(importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(stored(fake, 'examples', example.importKey).tokenLinks).toHaveLength(3)
  })
})
