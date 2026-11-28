import { describe, expect, test } from 'vitest'

import { defaultLearningSetup, type LearningOptions } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import {
  InMemoryContentIndex,
  InMemoryReviewStates,
  InMemoryVocabularyRepository,
} from './in-memory'
import type { IndexWord, LearnerContext, WordReviewState } from './types'

const NOW = new Date('2026-11-28T10:00:00.000Z')
const LEARNER_ID = 7

/** `perBatch` words in each of `batches` batches: word ids 1, 2, … in rank order. */
function wordsIn(batches: number, perBatch = 10): IndexWord[] {
  return Array.from({ length: batches * perBatch }, (_, index) => ({
    batch: Math.floor(index / perBatch) + 1,
    id: index + 1,
    rank: index + 1,
  }))
}

function options(on: Partial<LearningOptions> = {}): LearningOptions {
  return { ...defaultLearningSetup.options, ...on }
}

function learner(
  overrides: Partial<Extract<LearnerContext, { kind: 'learner' }>> = {},
): LearnerContext {
  return {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: options({ batchPath: true }),
    ...overrides,
  }
}

function setup(
  words: IndexWord[] = wordsIn(3),
  reviewStates: WordReviewState[] = [],
) {
  const vocabulary = new InMemoryVocabularyRepository()
  const engine = new LearningEngine({
    content: new InMemoryContentIndex(words),
    reviews: new InMemoryReviewStates({ [LEARNER_ID]: reviewStates }),
    vocabulary,
  })
  return { engine, vocabulary }
}

describe('adding a word from its page', () => {
  test('puts the word in the vocabulary as a word the learner is learning', async () => {
    const { engine } = setup()

    await engine.addWord(LEARNER_ID, 4, { known: false }, NOW)

    const state = await engine.load(learner())
    expect(state.entryOf(4)).toEqual({
      addedAt: NOW,
      addedHow: 'added-from-page',
      known: false,
      stage: 'learning',
    })
    expect(state.entryOf(5)).toBeNull()
  })
})

describe('adding the same word again', () => {
  test('keeps one entry, from the first time it was added', async () => {
    const { engine, vocabulary } = setup()
    const later = new Date('2026-11-29T10:00:00.000Z')

    await engine.addWord(LEARNER_ID, 4, { known: false }, NOW)
    await engine.addWord(LEARNER_ID, 4, { known: false }, later)

    expect(await vocabulary.findByLearner(LEARNER_ID)).toHaveLength(1)
    expect((await engine.load(learner())).entryOf(4)?.addedAt).toEqual(NOW)
  })
})

describe('marking a word as known', () => {
  test('puts it in the vocabulary as a known word, which counts as learnt', async () => {
    const { engine } = setup()

    await engine.addWord(LEARNER_ID, 4, { known: true }, NOW)

    expect((await engine.load(learner())).entryOf(4)).toMatchObject({
      known: true,
      stage: 'learnt',
    })
  })

  test('turns a word the learner is learning into a known word', async () => {
    const { engine, vocabulary } = setup()

    await engine.addWord(LEARNER_ID, 4, { known: false }, NOW)
    await engine.addWord(LEARNER_ID, 4, { known: true }, NOW)

    expect(await vocabulary.findByLearner(LEARNER_ID)).toHaveLength(1)
    expect((await engine.load(learner())).entryOf(4)).toMatchObject({
      addedHow: 'added-from-page',
      known: true,
    })
  })

  test('adding a known word again to learn leaves it known', async () => {
    const { engine } = setup()

    await engine.addWord(LEARNER_ID, 4, { known: true }, NOW)
    await engine.addWord(LEARNER_ID, 4, { known: false }, NOW)

    expect((await engine.load(learner())).entryOf(4)?.known).toBe(true)
  })
})

describe('the starting batch', () => {
  test('starting at batch 5 makes batches 1–4 known and batch 5 current', async () => {
    const { engine } = setup(wordsIn(6))

    const added = await engine.applyStartingBatch(LEARNER_ID, 5, NOW)

    expect(added).toBe(40)
    const state = await engine.load(learner())
    for (const wordId of [1, 10, 11, 40]) {
      expect(state.entryOf(wordId)).toMatchObject({
        addedHow: 'starting-batch',
        known: true,
        stage: 'learnt',
      })
    }
    expect(state.entryOf(41)).toBeNull()
    expect(state.currentBatch()).toBe(5)
  })

  test('batch 1 adds nothing', async () => {
    const { engine, vocabulary } = setup()

    expect(await engine.applyStartingBatch(LEARNER_ID, 1, NOW)).toBe(0)
    expect(await vocabulary.findByLearner(LEARNER_ID)).toEqual([])
  })

  test('a later starting batch adds the newly covered batches and never removes a word', async () => {
    const { engine } = setup(wordsIn(6))
    await engine.addWord(LEARNER_ID, 35, { known: false }, NOW)
    await engine.applyStartingBatch(LEARNER_ID, 3, NOW)

    expect(await engine.applyStartingBatch(LEARNER_ID, 5, NOW)).toBe(19)
    expect(await engine.applyStartingBatch(LEARNER_ID, 2, NOW)).toBe(0)

    const state = await engine.load(learner())
    expect(state.entryOf(20)?.known).toBe(true)
    expect(state.entryOf(40)?.known).toBe(true)
    // The word the learner added keeps its own entry.
    expect(state.entryOf(35)).toMatchObject({ addedHow: 'added-from-page', known: false })
    expect(state.currentBatch()).toBe(5)
  })
})

describe('the current batch', () => {
  test('is the first batch whose words are not all in the vocabulary, however they were added', async () => {
    const { engine } = setup(wordsIn(3))
    for (let wordId = 1; wordId <= 10; wordId += 1) {
      await engine.addWord(LEARNER_ID, wordId, { known: wordId % 2 === 0 }, NOW)
    }

    expect((await engine.load(learner())).currentBatch()).toBe(2)
  })

  test('is batch 1 for an empty vocabulary', async () => {
    const { engine } = setup()

    expect((await engine.load(learner())).currentBatch()).toBe(1)
  })

  test('leaves out hidden words only when the learner hides them', async () => {
    const words = wordsIn(2).map((word) =>
      word.id === 10 ? { ...word, meanings: [{ usageLabels: ['vulgar'] }] } : word,
    )
    const { engine } = setup(words)
    for (let wordId = 1; wordId <= 9; wordId += 1) {
      await engine.addWord(LEARNER_ID, wordId, { known: true }, NOW)
    }

    expect((await engine.load(learner())).currentBatch()).toBe(1)
    expect(
      (
        await engine.load(
          learner({ options: options({ batchPath: true, hideVulgarAndOffensiveWords: true }) }),
        )
      ).currentBatch(),
    ).toBe(2)
  })

  test('is null once every batch is in the vocabulary', async () => {
    const { engine } = setup(wordsIn(2))
    await engine.applyStartingBatch(LEARNER_ID, 3, NOW)

    expect((await engine.load(learner())).currentBatch()).toBeNull()
  })

  test("is a visitor's own current batch", async () => {
    const { engine } = setup(wordsIn(6))

    const state = await engine.load({ currentBatch: 4, kind: 'visitor', options: options() })

    expect(state.currentBatch()).toBe(4)
    expect(state.entryOf(1)).toBeNull()
  })
})

describe('batch progress', () => {
  test('counts each batch’s words in the vocabulary, whichever way they were added', async () => {
    const { engine } = setup(wordsIn(3))
    await engine.applyStartingBatch(LEARNER_ID, 2, NOW)
    await engine.addWord(LEARNER_ID, 11, { known: false }, NOW)
    await engine.addWord(LEARNER_ID, 12, { known: true }, NOW)

    const state = await engine.load(learner())

    expect(state.batchProgress()).toEqual([
      { batch: 1, inVocabulary: 10, total: 10 },
      { batch: 2, inVocabulary: 2, total: 10 },
      { batch: 3, inVocabulary: 0, total: 10 },
    ])
    expect(state.progressOf(2)).toEqual({ batch: 2, inVocabulary: 2, total: 10 })
    expect(state.progressOf(9)).toBeNull()
  })

  test('leaves hidden words out of both counts when the learner hides them', async () => {
    const words = wordsIn(1).map((word) =>
      word.id <= 2 ? { ...word, usageLabels: ['offensive'] } : word,
    )
    const { engine } = setup(words)
    await engine.addWord(LEARNER_ID, 1, { known: true }, NOW)
    await engine.addWord(LEARNER_ID, 3, { known: true }, NOW)

    const hiding = await engine.load(
      learner({ options: options({ hideVulgarAndOffensiveWords: true }) }),
    )
    const plain = await engine.load(learner())

    expect(hiding.progressOf(1)).toEqual({ batch: 1, inVocabulary: 1, total: 8 })
    expect(plain.progressOf(1)).toEqual({ batch: 1, inVocabulary: 2, total: 10 })
  })

  test('is nothing for a visitor', async () => {
    const { engine } = setup()

    const state = await engine.load({ currentBatch: 2, kind: 'visitor', options: options() })

    expect(state.batchProgress()).toBeNull()
    expect(state.progressOf(1)).toBeNull()
  })
})
