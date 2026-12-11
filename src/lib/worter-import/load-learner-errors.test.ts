// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedGrammarTopic } from './grammar-topics'
import type { PreparedLearnerError } from './learner-errors'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

const topic = (importKey: string, order: number): PreparedGrammarTopic => ({
  category: 'Nouns',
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
  sentenceShare: 1,
  slug: importKey,
  summary: `About ${importKey}.`,
})
const adjectiveEndings = topic('adjective-endings', 1)
const nounPlural = topic('noun-plural', 2)

const wrongEnding: PreparedLearnerError = {
  description: 'Wrong ending: an existing form in the wrong case, gender or number',
  errorType: 'G_Morphol_Wrong',
  examples: [
    { correctedSentence: 'Ich habe einen Bruder.', learnerSentence: 'Ich habe [ein] Bruder.', level: 'A1', textId: null, topic: null },
    {
      correctedSentence: 'Es gibt viele Grünanlagen.',
      learnerSentence: 'Es gibt viele [Grünanlage].',
      level: 'A2',
      textId: '1031_0003387',
      topic: 'noun-plural',
    },
  ],
  importKey: 'G_Morphol_Wrong',
  levels: [
    { errors: 137, level: 'A1', per100Words: 6.19, texts: 57, words: 2212 },
    { errors: 918, level: 'A2', per100Words: 4.36, texts: 306, words: 21038 },
  ],
  topic: 'adjective-endings',
}

function bundleOf(errors: PreparedLearnerError[], topics = [adjectiveEndings, nounPlural]) {
  return preparedBundle({ 'grammar-topics': topics, 'learner-errors': errors })
}

const now = () => new Date('2026-12-11T10:00:00.000Z')

function versionedFake() {
  return createFakePayload({}, { versioned: ['grammar-topics', 'learner-errors'] })
}

type Fake = ReturnType<typeof createFakePayload>

function stored(fake: Fake, collection: string, importKey: string) {
  const doc = fake.docs(collection).find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored ${collection} ${importKey}`)
  return doc
}

function errorCounts(importRun: { counts?: { collection: string }[] | null }) {
  return importRun.counts?.find((counts) => counts.collection === 'learner-errors')
}

describe('load: learner errors', () => {
  test('the first import creates each error type published, with its levels and its examples linked to their topics', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([wrongEnding]), { now })

    expect(stored(fake, 'learner-errors', 'G_Morphol_Wrong')).toMatchObject({
      _status: 'published',
      description: 'Wrong ending: an existing form in the wrong case, gender or number',
      edited: false,
      errorType: 'G_Morphol_Wrong',
      examples: [
        { correctedSentence: 'Ich habe einen Bruder.', learnerSentence: 'Ich habe [ein] Bruder.', level: 'A1', textId: null, topic: null },
        {
          correctedSentence: 'Es gibt viele Grünanlagen.',
          learnerSentence: 'Es gibt viele [Grünanlage].',
          level: 'A2',
          textId: '1031_0003387',
          topic: stored(fake, 'grammar-topics', 'noun-plural').id,
        },
      ],
      levels: [
        { errors: 137, level: 'A1', per100Words: 6.19, texts: 57, words: 2212 },
        { errors: 918, level: 'A2', per100Words: 4.36, texts: 306, words: 21038 },
      ],
      lifecycleStatus: 'active',
      topic: stored(fake, 'grammar-topics', 'adjective-endings').id,
    })
    expect(errorCounts(importRun)).toMatchObject({ created: 1, inBundle: 1, loaded: 1 })
  })

  test('a repeat import leaves it untouched and unedited, also with the row ids Postgres gives array rows', async () => {
    const fake = versionedFake()
    const bundle = bundleOf([wrongEnding])
    await loadBundle(fake.payload, bundle, { now })
    const readBack = fake.docs('learner-errors').map((doc) => ({
      ...doc,
      examples: (doc.examples as object[]).map((row, index) => ({ ...row, id: `example-${index}` })),
      levels: (doc.levels as object[]).map((row, index) => ({ ...row, id: `level-${index}` })),
    }))
    const fresh = createFakePayload(
      { 'grammar-topics': fake.docs('grammar-topics'), 'learner-errors': readBack },
      { versioned: ['grammar-topics', 'learner-errors'] },
    )

    const { importRun } = await loadBundle(fresh.payload, bundle, { now })
    expect(errorCounts(importRun)).toMatchObject({ created: 0, untouched: 1, updated: 0 })

    // Not edited: a Wörter change still updates it.
    const changed = await loadBundle(fresh.payload, bundleOf([{ ...wrongEnding, description: 'Wrong ending' }]), { now })
    expect(errorCounts(changed.importRun)).toMatchObject({ conflicts: 0, updated: 1 })
  })

  test('a Wörter change to an unedited error type updates it', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([wrongEnding]), { now })

    const { importRun } = await loadBundle(
      fake.payload,
      bundleOf([{ ...wrongEnding, levels: [{ ...wrongEnding.levels[0], per100Words: 6.2 }, wrongEnding.levels[1]] }]),
      { now },
    )

    expect(errorCounts(importRun)).toMatchObject({ updated: 1 })
    expect(stored(fake, 'learner-errors', 'G_Morphol_Wrong')).toMatchObject({ levels: [{ per100Words: 6.2 }, { per100Words: 4.36 }] })
  })

  test("an editor's change to an example makes it edited: a later Wörter change is an import conflict", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([wrongEnding]), { now })
    const doc = stored(fake, 'learner-errors', 'G_Morphol_Wrong')
    const examples = doc.examples as Record<string, unknown>[]
    await fake.payload.update({
      collection: 'learner-errors',
      data: { examples: [{ ...examples[0], correctedSentence: 'Ich habe einen großen Bruder.' }, examples[1]] },
      id: doc.id,
    } as never)

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...wrongEnding, description: 'Wrong ending' }]), { now })

    expect(errorCounts(importRun)).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'learner-errors', 'G_Morphol_Wrong')).toMatchObject({ openImportConflict: true })
  })

  test('an error type Wörter no longer has is archived', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([wrongEnding, { ...wrongEnding, errorType: 'G_Art', importKey: 'G_Art' }]), { now })

    const { importRun } = await loadBundle(fake.payload, bundleOf([wrongEnding]), { now })

    expect(errorCounts(importRun)).toMatchObject({ archived: 1 })
    expect(stored(fake, 'learner-errors', 'G_Art')).toMatchObject({ lifecycleStatus: 'archived' })
  })

  test("a topic the bundle doesn't hold is left out, and linked once a later import brings it", async () => {
    const fake = versionedFake()
    const subset = bundleOf([wrongEnding], [adjectiveEndings])
    await loadBundle(fake.payload, { ...subset, manifest: { ...subset.manifest, subset: true } }, { now })
    expect(stored(fake, 'learner-errors', 'G_Morphol_Wrong')).toMatchObject({ examples: [{ topic: null }, { topic: null }] })

    const { importRun } = await loadBundle(fake.payload, bundleOf([wrongEnding]), { now })

    expect(errorCounts(importRun)).toMatchObject({ updated: 1 })
    expect(stored(fake, 'learner-errors', 'G_Morphol_Wrong')).toMatchObject({
      examples: [{ topic: null }, { topic: stored(fake, 'grammar-topics', 'noun-plural').id }],
    })
  })
})
