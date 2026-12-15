// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedBundle } from './bundle'
import { fingerprintFields, importFingerprint } from './fingerprint'
import { importedGrammarExercises, type PreparedGrammarExercise } from './grammar-exercises'
import { importedGrammarTopics, type PreparedGrammarTopic } from './grammar-topics'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

const boise = {
  sourceLicense: 'CC BY 4.0',
  sourceTitle: 'Der Akkusativ – The accusative case',
  sourceUrl: 'https://boisestate.pressbooks.pub/grammardeutschimblickgerm101/chapter/83/',
}
const accusative: PreparedGrammarTopic = {
  category: 'Cases',
  cefrLevel: 'A1',
  conversionWarnings: [],
  englishTitle: 'The accusative case',
  explanationCredits: [boise, null],
  explanations: [richTextParagraphs('The accusative marks the direct object.'), richTextParagraphs('A tip of our own.')],
  firstBatch: 1,
  importKey: 'accusative',
  links: [],
  name: 'Der Akkusativ',
  order: 14,
  prerequisites: [],
  rule: 'accusative_object',
  sentenceShare: 47.78,
  slug: 'accusative',
  summary: 'The accusative marks the direct object.',
}
/** A topic that has only an explanation of Wörter's own. */
const ownTopic: PreparedGrammarTopic = {
  ...accusative,
  explanationCredits: [null],
  explanations: [richTextParagraphs('Written for Wörter.')],
  importKey: 'particles',
  slug: 'particles',
}

const zum = {
  sourceAuthor: 'Karl Kirst',
  sourceLicense: 'CC BY-SA 4.0',
  sourceUrl: 'https://apps.zum.de/apps/31417',
}
const noCredit = { sourceAuthor: null, sourceLicense: null, sourceUrl: null }
const credited: PreparedGrammarExercise = {
  answers: [{ alternatives: [], answer: 'den' }],
  cefrLevel: 'A1',
  exerciseType: 'fill-in',
  grading: 'exact',
  hint: null,
  importKey: 'zum_31417:0',
  instructions: null,
  options: [],
  order: 1,
  prompt: 'Ich sehe ___ Hund.',
  set: 'zum_31417',
  ...zum,
  topic: 'accusative',
}
const own: PreparedGrammarExercise = { ...credited, ...noCredit, importKey: 'own:0', order: 2, set: 'own' }

const bundle = preparedBundle({
  'grammar-exercises': [credited, own],
  'grammar-topics': [accusative, ownTopic],
})

type Fake = ReturnType<typeof createFakePayload>
type Data = Record<string, unknown>

const versioned = { versioned: ['grammar-topics', 'grammar-exercises'] }
const load = (fake: Fake, prepared: PreparedBundle = bundle) =>
  loadBundle(fake.payload, prepared, { now: () => new Date('2026-12-15T10:00:00.000Z') })

function stored(fake: Fake, collection: 'grammar-exercises' | 'grammar-topics', importKey: string) {
  const doc = fake.docs(collection).find((entry) => entry.importKey === importKey)
  if (!doc) throw new Error(`No stored ${collection} ${importKey}`)
  return doc
}

function counts(run: Awaited<ReturnType<typeof loadBundle>>, collection: string) {
  return run.importRun.counts?.find((entry: { collection: string }) => entry.collection === collection)
}

/** The database as the import before #97 left it: no credits, and fingerprints that know none. */
async function importedBefore(): Promise<Fake> {
  const current = createFakePayload()
  await load(current)
  const withFingerprint = (doc: Data, values: Data) => ({
    ...doc,
    id: doc.id as number,
    importFingerprint: importFingerprint(values),
    importFingerprintFields: fingerprintFields(values),
  })
  const topicRules = importedGrammarTopics(new Map())
  return createFakePayload(
    {
      'grammar-exercises': current.docs('grammar-exercises').map(({ sourceAuthor, sourceLicense, sourceUrl, ...doc }) => {
        void [sourceAuthor, sourceLicense, sourceUrl]
        return withFingerprint(doc, importedGrammarExercises.importedValues(doc))
      }),
      'grammar-topics': current.docs('grammar-topics').map((doc) => {
        const { explanations } = doc.english as { explanations: { explanation: unknown }[] }
        const before = { ...doc, english: { explanations: explanations.map(({ explanation }) => ({ explanation })) } }
        return withFingerprint(before, topicRules.importedValues(before))
      }),
    },
    versioned,
  )
}

describe("load: the credits of Wörter's text sources (#97)", () => {
  test('an explanation stores its credit beside its text, an exercise its own; texts of its own store none', async () => {
    const fake = createFakePayload({}, versioned)

    await load(fake)

    expect(stored(fake, 'grammar-topics', 'accusative').english).toEqual({
      explanations: [
        { explanation: accusative.explanations[0], ...boise },
        { explanation: accusative.explanations[1], sourceLicense: null, sourceTitle: null, sourceUrl: null },
      ],
    })
    expect(stored(fake, 'grammar-exercises', 'zum_31417:0')).toMatchObject({ ...zum, edited: false })
    expect(stored(fake, 'grammar-exercises', 'own:0')).toMatchObject(noCredit)
  })

  test('the same bundle again changes nothing', async () => {
    const fake = createFakePayload({}, versioned)
    await load(fake)
    fake.spies.update.mockClear()

    const run = await load(fake)

    expect(counts(run, 'grammar-topics')).toMatchObject({ conflicts: 0, untouched: 2, updated: 0 })
    expect(counts(run, 'grammar-exercises')).toMatchObject({ conflicts: 0, untouched: 2, updated: 0 })
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test("over content imported before, what has an outside source gets its credit; Wörter's own texts stay untouched", async () => {
    const fake = await importedBefore()

    const run = await load(fake)

    expect(counts(run, 'grammar-topics')).toMatchObject({ conflicts: 0, untouched: 1, updated: 1 })
    expect(counts(run, 'grammar-exercises')).toMatchObject({ conflicts: 0, untouched: 1, updated: 1 })
    expect(stored(fake, 'grammar-topics', 'accusative')).toMatchObject({
      edited: false,
      english: { explanations: [boise, {}] },
    })
    expect(stored(fake, 'grammar-exercises', 'zum_31417:0')).toMatchObject({ ...zum, edited: false })

    const repeat = await load(fake)
    expect(counts(repeat, 'grammar-topics')).toMatchObject({ untouched: 2, updated: 0 })
    expect(counts(repeat, 'grammar-exercises')).toMatchObject({ untouched: 2, updated: 0 })
  })

  test('over an edited document imported before, the credit is an import conflict (ADR 0001)', async () => {
    const fake = await importedBefore()
    await fake.payload.update({
      collection: 'grammar-topics',
      data: { summary: 'The direct object.' },
      id: stored(fake, 'grammar-topics', 'accusative').id,
    } as never)
    await fake.payload.update({
      collection: 'grammar-exercises',
      data: { hint: 'Masculine.' },
      id: stored(fake, 'grammar-exercises', 'zum_31417:0').id,
    } as never)

    const run = await load(fake)

    expect(counts(run, 'grammar-topics')).toMatchObject({ conflicts: 1, updated: 0 })
    expect(counts(run, 'grammar-exercises')).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'grammar-topics', 'accusative')).toMatchObject({
      openImportConflict: true,
      summary: 'The direct object.',
    })
    expect(stored(fake, 'grammar-exercises', 'zum_31417:0').sourceAuthor).toBeUndefined()
  })

  test("an editor's change to a credit makes the document edited: Wörter's next change is a conflict", async () => {
    const fake = createFakePayload({}, versioned)
    await load(fake)
    await fake.payload.update({
      collection: 'grammar-exercises',
      data: { sourceAuthor: 'K. Kirst' },
      id: stored(fake, 'grammar-exercises', 'zum_31417:0').id,
    } as never)

    const run = await load(
      fake,
      preparedBundle({ ...bundle.collections, 'grammar-exercises': [{ ...credited, hint: 'Masculine.' }, own] }),
    )

    expect(counts(run, 'grammar-exercises')).toMatchObject({ conflicts: 1, updated: 0 })
    expect(stored(fake, 'grammar-exercises', 'zum_31417:0')).toMatchObject({ hint: null, sourceAuthor: 'K. Kirst' })
  })
})
