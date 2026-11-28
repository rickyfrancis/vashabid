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
