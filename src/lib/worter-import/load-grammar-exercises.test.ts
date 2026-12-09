// @vitest-environment node
import { describe, expect, test } from 'vitest'

import { richTextParagraphs } from '../payload/fields/rich-text'
import { createFakePayload } from '../payload/seed/test-support/fake-payload'
import type { PreparedGrammarExercise } from './grammar-exercises'
import type { PreparedGrammarTopic } from './grammar-topics'
import { loadBundle } from './load'
import { preparedBundle } from './test-support/prepared-bundle'

const accusativeTopic: PreparedGrammarTopic = {
  category: 'Cases',
  cefrLevel: 'A1',
  conversionWarnings: [],
  englishTitle: 'The accusative case',
  explanations: [richTextParagraphs('The accusative marks the direct object.')],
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

const fillIn: PreparedGrammarExercise = {
  answers: [
    { alternatives: [], answer: 'den' },
    { alternatives: ['keinen'], answer: 'einen' },
  ],
  cefrLevel: null,
  exerciseType: 'fill-in',
  grading: 'exact',
  hint: 'Masculine nouns change in the accusative.',
  importKey: 'cas_03_01_fib:0',
  instructions: 'Fill in the article.',
  options: ['den', 'einen', 'keinen'],
  order: 1,
  prompt: 'Ich sehe ___ Wolf und ___ Hund.',
  set: 'cas_03_01_fib',
  topic: 'accusative',
}
const multipleChoice: PreparedGrammarExercise = {
  answers: [{ alternatives: [], answer: 'den' }],
  cefrLevel: 'A2',
  exerciseType: 'multiple-choice',
  grading: 'exact',
  hint: null,
  importKey: 'cas_03_04_mcr:0',
  instructions: null,
  options: ['der', 'den'],
  order: 2,
  prompt: 'Ich habe __________ Termin vergessen.',
  set: 'cas_03_04_mcr',
  topic: 'accusative',
}

function bundleOf(exercises: PreparedGrammarExercise[]) {
  return preparedBundle({ 'grammar-exercises': exercises, 'grammar-topics': [accusativeTopic] })
}

/** A clock that moves 250 ms per reading. */
function steppingClock(start = Date.parse('2026-11-28T10:00:00.000Z')) {
  let readings = 0
  return () => new Date(start + 250 * readings++)
}

function versionedFake() {
  return createFakePayload({}, { versioned: ['grammar-topics', 'grammar-exercises'] })
}

function storedExercise(fake: ReturnType<typeof createFakePayload>, importKey: string) {
  const exercise = fake.docs('grammar-exercises').find((doc) => doc.importKey === importKey)
  if (!exercise) throw new Error(`No stored grammar exercise ${importKey}`)
  return exercise
}

function exerciseCounts(run: { counts?: null | { collection: string }[] }) {
  return run.counts?.find((count) => count.collection === 'grammar-exercises')
}

describe('load: grammar exercises', () => {
  test('creates each exercise published, linked to its topic, with its answers and options as rows', async () => {
    const fake = versionedFake()

    const { importRun } = await loadBundle(fake.payload, bundleOf([fillIn, multipleChoice]), {
      now: steppingClock(),
    })

    const topicID = fake.docs('grammar-topics')[0].id
    expect(storedExercise(fake, 'cas_03_01_fib:0')).toMatchObject({
      _status: 'published',
      answers: [
        { alternatives: [], answer: 'den' },
        { alternatives: [{ alternative: 'keinen' }], answer: 'einen' },
      ],
      archivedByImport: false,
      cefrLevel: null,
      edited: false,
      exerciseType: 'fill-in',
      grading: 'exact',
      hint: 'Masculine nouns change in the accusative.',
      importKey: 'cas_03_01_fib:0',
      instructions: 'Fill in the article.',
      lifecycleStatus: 'active',
      openImportConflict: false,
      options: [{ option: 'den' }, { option: 'einen' }, { option: 'keinen' }],
      order: 1,
      prompt: 'Ich sehe ___ Wolf und ___ Hund.',
      set: 'cas_03_01_fib',
      topic: topicID,
    })
    expect(storedExercise(fake, 'cas_03_01_fib:0').importFingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(exerciseCounts(importRun)).toEqual(
      expect.objectContaining({ created: 2, inBundle: 2, loaded: 2 }),
    )
  })

  test('a second load of the same bundle leaves every exercise untouched', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([fillIn, multipleChoice]), { now: steppingClock() })

    const { importRun } = await loadBundle(fake.payload, bundleOf([fillIn, multipleChoice]), {
      now: steppingClock(),
    })

    expect(exerciseCounts(importRun)).toEqual(expect.objectContaining({ created: 0, untouched: 2, updated: 0 }))
    expect(fake.spies.update).not.toHaveBeenCalled()
  })

  test('stored rows with their ids are not an edit (Postgres gives every array row an id)', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([fillIn]), { now: steppingClock() })
    const stored = storedExercise(fake, 'cas_03_01_fib:0')
    await fake.payload.update({
      collection: 'grammar-exercises',
      data: {
        answers: [
          { alternatives: [], answer: 'den', id: 'a1' },
          { alternatives: [{ alternative: 'keinen', id: 'b1' }], answer: 'einen', id: 'a2' },
        ],
        options: [
          { id: 'o1', option: 'den' },
          { id: 'o2', option: 'einen' },
          { id: 'o3', option: 'keinen' },
        ],
      },
      id: stored.id,
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...fillIn, hint: 'A new hint.' }]), {
      now: steppingClock(),
    })

    expect(exerciseCounts(importRun)).toEqual(expect.objectContaining({ conflicts: 0, updated: 1 }))
    expect(storedExercise(fake, 'cas_03_01_fib:0').hint).toBe('A new hint.')
  })

  test('an unedited exercise Wörter changed is updated', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([fillIn]), { now: steppingClock() })

    const changed = { ...fillIn, answers: [fillIn.answers[0], { alternatives: ['keinen', 'meinen'], answer: 'einen' }] }
    const { importRun } = await loadBundle(fake.payload, bundleOf([changed]), { now: steppingClock() })

    expect(storedExercise(fake, 'cas_03_01_fib:0').answers).toEqual([
      { alternatives: [], answer: 'den' },
      { alternatives: [{ alternative: 'keinen' }, { alternative: 'meinen' }], answer: 'einen' },
    ])
    expect(exerciseCounts(importRun)).toEqual(expect.objectContaining({ updated: 1 }))
  })

  test('an edited exercise Wörter changed is left as it is and reported as an import conflict', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([fillIn]), { now: steppingClock() })
    const stored = storedExercise(fake, 'cas_03_01_fib:0')
    await fake.payload.update({
      collection: 'grammar-exercises',
      data: { hint: 'An editor’s hint.' },
      id: stored.id,
    })

    const { importRun } = await loadBundle(fake.payload, bundleOf([{ ...fillIn, prompt: 'Ich sehe ___ Wolf, ___ Hund.' }]), {
      now: steppingClock(),
    })

    expect(storedExercise(fake, 'cas_03_01_fib:0')).toMatchObject({
      hint: 'An editor’s hint.',
      openImportConflict: true,
      prompt: 'Ich sehe ___ Wolf und ___ Hund.',
    })
    expect(exerciseCounts(importRun)).toEqual(expect.objectContaining({ conflicts: 1 }))
    expect(importRun.conflicts).toEqual([
      expect.objectContaining({ collection: 'grammar-exercises', importKey: 'cas_03_01_fib:0' }),
    ])
  })

  test('an exercise missing from the new Wörter version is archived, not deleted', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([fillIn, multipleChoice]), { now: steppingClock() })

    const { importRun } = await loadBundle(fake.payload, bundleOf([fillIn]), { now: steppingClock() })

    expect(storedExercise(fake, 'cas_03_04_mcr:0')).toMatchObject({
      archivedByImport: true,
      lifecycleStatus: 'archived',
    })
    expect(importRun.archived).toEqual([
      expect.objectContaining({ collection: 'grammar-exercises', importKey: 'cas_03_04_mcr:0' }),
    ])
  })

  test('a subset of Wörter (the seed fixture) archives no exercise it leaves out', async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([fillIn, multipleChoice]), { now: steppingClock() })

    const subset = bundleOf([fillIn])
    subset.manifest.subset = true
    const { importRun } = await loadBundle(fake.payload, subset, { now: steppingClock() })

    expect(storedExercise(fake, 'cas_03_04_mcr:0')).toMatchObject({ lifecycleStatus: 'active' })
    expect(importRun.archived).toEqual([])
  })

  test("the fingerprint records the exercise's imported fields", async () => {
    const fake = versionedFake()
    await loadBundle(fake.payload, bundleOf([fillIn]), { now: steppingClock() })

    expect(storedExercise(fake, 'cas_03_01_fib:0').importFingerprintFields).toEqual([
      'answers',
      'cefrLevel',
      'exerciseType',
      'grading',
      'hint',
      'instructions',
      'options',
      'order',
      'prompt',
      'set',
      'topic',
    ])
  })
})
