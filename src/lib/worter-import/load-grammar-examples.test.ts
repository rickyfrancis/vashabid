// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedWord } from './bundle'
import type { PreparedGrammarTopic } from './grammar-topics'
import { importedExamples, type PreparedExample } from './examples'
import { fingerprintFields, importFingerprint } from './fingerprint'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'
import { noWordMeasures } from './word-measures'

function grammarTopic(importKey: string, order: number): PreparedGrammarTopic {
  return {
    category: 'Cases',
    cefrLevel: 'A1',
    conversionWarnings: [],
    englishTitle: importKey,
    explanations: [richTextParagraphs(`About ${importKey}.`)],
    firstBatch: 1,
    importKey,
    links: [],
    name: importKey,
    order,
    prerequisites: [],
    rule: null,
    sentenceShare: null,
    slug: importKey,
    summary: `About ${importKey}.`,
  }
}

const nounGender = grammarTopic('noun-gender', 1)
const accusative = grammarTopic('accusative', 14)

const sehen: PreparedWord = {
  batch: 1,
  cefrEstimated: false,
  cefrLevel: 'A1',
  englishTerms: ['see'],
  gender: null,
  headword: 'sehen',
  importKey: 'sehen|verb',
  lemma: 'sehen',
  measures: noWordMeasures,
  rank: 60,
  slug: 'sehen',
  usageLabels: [],
  wordType: 'verb',
}

/** A grammar example: owned by its topic, which it carries as its grammar topic. */
const grammarExample: PreparedExample = {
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
  recordingUrl: 'https://tatoeba.org/audio/download/68679',
  unknownWords: null,
  word: null,
}

/** A word's example with the grammar topics Wörter finds in it. */
const wordExample: PreparedExample = {
  allWordsMaxBatch: null,
  englishTranslation: 'I see the dog.',
  germanSentence: 'Ich sehe den Hund.',
  grammarTopic: null,
  grammarTopics: ['noun-gender', 'accusative'],
  importKey: 'sehen|verb|learner-sentence|Ich sehe den Hund.',
  kind: 'learner-sentence',
  meaningId: null,
  newsArticleUrl: null,
  newsDate: null,
  order: 0,
  otherWordsMaxBatch: 1,
  recordingUrl: null,
  unknownWords: 0,
  word: 'sehen|verb',
}

function bundleOf(examples: PreparedExample[], topics: PreparedGrammarTopic[] = [nounGender, accusative]) {
  return preparedBundle({ examples, 'grammar-topics': topics, words: [sehen] })
}

const now = () => new Date('2026-12-09T10:00:00.000Z')

type Fake = ReturnType<typeof createFakePayload>

function versionedFake() {
  return createFakePayload({}, { versioned: ['words', 'grammar-topics', 'examples'] })
}

function storedExample(fake: Fake, importKey: string) {
  const example = fake.docs('examples').find((doc) => doc.importKey === importKey)
  if (!example) throw new Error(`No stored example ${importKey}`)
  return example
}

function topicID(fake: Fake, importKey: string) {
  const topic = fake.docs('grammar-topics').find((doc) => doc.importKey === importKey)
  if (!topic) throw new Error(`No stored grammar topic ${importKey}`)
  return topic.id
}

function exampleCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'examples')
}

describe('load: grammar examples', () => {
  test('the first import creates a grammar example, published, owned by its topic and with no word', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([grammarExample]), { now })

    const stored = storedExample(fake, grammarExample.importKey)
    expect(stored).toMatchObject({
      _status: 'published',
      edited: false,
      english: { translation: "Who's that girl?" },
      germanSentence: 'Wer ist das Mädchen da?',
      grammarTopic: topicID(fake, 'noun-gender'),
      grammarTopics: [topicID(fake, 'noun-gender')],
      importFingerprintFields: expect.arrayContaining(['allWordsMaxBatch', 'grammarTopic', 'grammarTopics']),
      kind: 'learner-sentence',
      lifecycleStatus: 'active',
      order: 0,
      recordingUrl: 'https://tatoeba.org/audio/download/68679',
      scores: { allWordsMaxBatch: 3, otherWordsMaxBatch: null, unknownWords: null },
      word: null,
    })
    expect(exampleCounts(importRun)).toMatchObject({ created: 1, inBundle: 1, loaded: 1 })
  })

  test("a word's example links the grammar topics found in it, in learning order", async () => {
    const fake = versionedFake()

    await loadBundle(fake.payload, bundleOf([wordExample]), { now })

    expect(storedExample(fake, wordExample.importKey)).toMatchObject({
      grammarTopic: null,
      grammarTopics: [topicID(fake, 'noun-gender'), topicID(fake, 'accusative')],
      word: fake.docs('words')[0].id,
    })
  })

  test('a repeat import leaves both untouched, also as Postgres returns them (topics as documents)', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([grammarExample, wordExample])
    await loadBundle(fake.payload, bundle, { now })
    fake.spies.update.mockClear()

    const repeat = await loadBundle(fake.payload, bundle, { now })

    expect(exampleCounts(repeat.importRun)).toMatchObject({ created: 0, untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()

    const readBack = fake.docs('examples').map((doc) => ({
      ...doc,
      grammarTopic: doc.grammarTopic === null ? null : { id: doc.grammarTopic, slug: 'noun-gender' },
      grammarTopics: (doc.grammarTopics as number[]).map((id) => ({ id, slug: 'topic' })),
    }))
    const fresh = createFakePayload(
      { examples: readBack, 'grammar-topics': fake.docs('grammar-topics'), words: fake.docs('words') },
      { versioned: ['words', 'grammar-topics', 'examples'] },
    )
    const fromPostgres = await loadBundle(fresh.payload, bundle, { now })

    expect(exampleCounts(fromPostgres.importRun)).toMatchObject({ untouched: 2, updated: 0 })
  })

  test('Wörter finding another grammar topic in an unedited example updates it', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([wordExample]), { now })

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...wordExample, grammarTopics: ['accusative'] }]),
      { now },
    )

    expect(exampleCounts(importRun)).toMatchObject({ updated: 1 })
    expect(storedExample(fake, wordExample.importKey)).toMatchObject({
      edited: false,
      grammarTopics: [topicID(fake, 'accusative')],
    })
  })

  test("an editor's change to the grammar topics in it makes the example edited: a later Wörter change is a conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([wordExample]), { now })
    const stored = storedExample(fake, wordExample.importKey)
    await fake.payload.update({
      collection: 'examples',
      data: { grammarTopics: [topicID(fake, 'accusative')] },
      id: stored.id,
    } as never)

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...wordExample, grammarTopics: ['noun-gender'] }]),
      { now },
    )

    expect(exampleCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(storedExample(fake, wordExample.importKey)).toMatchObject({
      grammarTopics: [topicID(fake, 'accusative')],
      openImportConflict: true,
    })
  })

  test('an example stored before #31 (no grammar fields in its fingerprint) is untouched, or updated when Wörter labels it', async () => {
    const fake = versionedFake()
    const unlabelled = { ...wordExample, grammarTopics: [] }
    await loadBundle(fake.payload, bundleOf([unlabelled]), { now })
    const stored = storedExample(fake, wordExample.importKey)
    // As #23 stored it: no grammar fields, a fingerprint over #23's fields only.
    const { grammarTopic: _owner, grammarTopics: _topics, ...stored23 } = stored
    void _owner
    void _topics
    const old = { ...stored23, scores: { otherWordsMaxBatch: 1, unknownWords: 0 } }
    const { allWordsMaxBatch, grammarTopic, grammarTopics, ...values23 } = importedExamples.importedValues(old)
    void [allWordsMaxBatch, grammarTopic, grammarTopics]
    Object.assign(old, {
      importFingerprint: importFingerprint(values23),
      importFingerprintFields: fingerprintFields(values23),
    })
    const oldFake = () =>
      createFakePayload(
        { examples: [old], 'grammar-topics': fake.docs('grammar-topics'), words: fake.docs('words') },
        { versioned: ['words', 'grammar-topics', 'examples'] },
      )

    const same = await loadBundle(oldFake().payload, bundleOf([unlabelled]), { now })
    expect(exampleCounts(same.importRun)).toMatchObject({ conflicts: 0, untouched: 1, updated: 0 })

    const labelled = oldFake()
    const relabelled = await loadBundle(labelled.payload, bundleOf([wordExample]), { now })
    expect(exampleCounts(relabelled.importRun)).toMatchObject({ conflicts: 0, updated: 1 })
    expect(storedExample(labelled, wordExample.importKey)).toMatchObject({
      grammarTopics: [topicID(labelled, 'noun-gender'), topicID(labelled, 'accusative')],
    })
  })

  test('a grammar example whose topic is not in the bundle stops the load', async () => {
    const fake = versionedFake()

    await expect(loadBundle(fake.payload, bundleOf([grammarExample], [accusative]), { now })).rejects.toThrow(
      'Example noun-gender|Wer ist das Mädchen da? needs the grammar topic noun-gender, which is not loaded',
    )
  })

  test('a grammar topic found in an example that is not in the bundle stops the load', async () => {
    const fake = versionedFake()

    await expect(loadBundle(fake.payload, bundleOf([wordExample], [accusative]), { now })).rejects.toThrow(
      'Example sehen|verb|learner-sentence|Ich sehe den Hund. needs the grammar topic noun-gender, which is not loaded',
    )
  })

  test('a subset (the seed fixture) leaves out a grammar topic found in an example that the database does not hold', async () => {
    const fake = versionedFake()
    const subset = bundleOf([wordExample], [accusative])
    subset.manifest.subset = true

    await loadBundle(fake.payload, subset, { now })

    expect(storedExample(fake, wordExample.importKey)).toMatchObject({
      grammarTopics: [topicID(fake, 'accusative')],
    })
  })

  test('a subset over a full import keeps the grammar topics the full import found: the example is untouched', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([wordExample]), { now })
    fake.spies.update.mockClear()
    const subset = bundleOf([wordExample], [accusative])
    subset.manifest.subset = true

    const { importRun } = await loadBundle(fake.payload, subset, { now })

    expect(exampleCounts(importRun)).toMatchObject({ untouched: 1, updated: 0 })
    expect(storedExample(fake, wordExample.importKey)).toMatchObject({
      grammarTopics: [topicID(fake, 'noun-gender'), topicID(fake, 'accusative')],
    })
  })

  test("a bundle prepared before #31 (examples without the grammar fields) loads them as having none", async () => {
    const { allWordsMaxBatch, grammarTopic, grammarTopics, ...before31 } = { ...wordExample, grammarTopics: [] }
    void [allWordsMaxBatch, grammarTopic, grammarTopics]
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([before31 as PreparedExample]), { now })

    expect(exampleCounts(importRun)).toMatchObject({ created: 1, loaded: 1 })
    expect(storedExample(fake, wordExample.importKey)).toMatchObject({
      grammarTopic: null,
      grammarTopics: [],
      scores: { allWordsMaxBatch: null },
    })

    // The same example from a bundle prepared with #31 (no topics in it) is the same document, untouched.
    const current = await loadBundle(fake.payload, bundleOf([{ ...wordExample, grammarTopics: [] }]), { now })
    expect(exampleCounts(current.importRun)).toMatchObject({ untouched: 1, updated: 0 })
  })
})
