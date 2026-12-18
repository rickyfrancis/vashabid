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
function wordsIn(batches: number, perBatch = 10): (IndexWord & { id: number })[] {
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

  test('a word another tab added in the meantime is made known, not added twice (#145)', async () => {
    const vocabulary = new InMemoryVocabularyRepository()
    // The other tab's entry arrives after this one looked: the first look finds nothing, the insert finds it.
    let looked = false
    const racing = Object.assign(Object.create(vocabulary) as InMemoryVocabularyRepository, {
      findEntry: async (...args: Parameters<InMemoryVocabularyRepository['findEntry']>) => {
        if (looked) return vocabulary.findEntry(...args)
        looked = true
        await vocabulary.add(LEARNER_ID, { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: false, wordId: 4 })
        return null
      },
    })
    const engine = new LearningEngine({
      content: new InMemoryContentIndex(wordsIn(3)),
      reviews: new InMemoryReviewStates({ [LEARNER_ID]: [] }),
      vocabulary: racing,
    })

    expect(await engine.addWord(LEARNER_ID, 4, { known: true }, NOW)).toBe('marked-known')
    expect(await vocabulary.findByLearner(LEARNER_ID)).toHaveLength(1)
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
      { batch: 1, inVocabulary: 10, learnt: 10, total: 10 },
      { batch: 2, inVocabulary: 2, learnt: 1, total: 10 },
      { batch: 3, inVocabulary: 0, learnt: 0, total: 10 },
    ])
    expect(state.progressOf(2)).toEqual({ batch: 2, inVocabulary: 2, learnt: 1, total: 10 })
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

    expect(hiding.progressOf(1)).toEqual({ batch: 1, inVocabulary: 1, learnt: 1, total: 8 })
    expect(plain.progressOf(1)).toEqual({ batch: 1, inVocabulary: 2, learnt: 2, total: 10 })
  })

  test('is nothing for a visitor', async () => {
    const { engine } = setup()

    const state = await engine.load({ currentBatch: 2, kind: 'visitor', options: options() })

    expect(state.batchProgress()).toBeNull()
    expect(state.progressOf(1)).toBeNull()
  })
})

const ids = (words: { word: IndexWord }[]) => words.map((entry) => entry.word.id)

function reviewState(wordId: number, introducedAt: string, stabilityDays = 1): WordReviewState {
  return { introducedAt: new Date(introducedAt), stabilityDays, wordId }
}

describe("today's new words", () => {
  test('on the batch path: the current batch in rank order, skipping known and hidden words', async () => {
    const words = wordsIn(2).map((word) =>
      word.id === 3 ? { ...word, usageLabels: ['vulgar'] } : word,
    )
    const { engine } = setup(words)
    await engine.addWord(LEARNER_ID, 2, { known: true }, NOW)

    const state = await engine.load(
      learner({
        dailyNewWordLimit: 5,
        options: options({ batchPath: true, hideVulgarAndOffensiveWords: true }),
      }),
    )
    const today = state.todaysNewWords(NOW)

    expect(ids(today)).toEqual([1, 4, 5, 6, 7])
    expect(today.every((entry) => entry.source === 'batch-path')).toBe(true)
  })

  test('hand-added words come first, in the order added; the batch path fills the rest', async () => {
    const { engine } = setup(wordsIn(3))
    await engine.addWord(LEARNER_ID, 25, { known: false }, new Date('2026-11-27T08:00:00Z'))
    await engine.addWord(LEARNER_ID, 12, { known: false }, new Date('2026-11-27T09:00:00Z'))
    await engine.addWord(LEARNER_ID, 13, { known: true }, new Date('2026-11-27T07:00:00Z'))

    const today = (await engine.load(learner({ dailyNewWordLimit: 4 }))).todaysNewWords(NOW)

    expect(today.map((entry) => [entry.word.id, entry.source])).toEqual([
      [25, 'vocabulary'],
      [12, 'vocabulary'],
      [1, 'batch-path'],
      [2, 'batch-path'],
    ])
  })

  test('hand-added words beyond the limit wait for another day', async () => {
    const { engine } = setup(wordsIn(3))
    for (const wordId of [21, 22, 23]) {
      await engine.addWord(LEARNER_ID, wordId, { known: false }, NOW)
    }

    expect(ids((await engine.load(learner({ dailyNewWordLimit: 2 }))).todaysNewWords(NOW))).toEqual(
      [21, 22],
    )
  })

  test('without the batch path only hand-added words are fed, and hidden ones are left out', async () => {
    const words = wordsIn(2).map((word) =>
      word.id === 15 ? { ...word, usageLabels: ['vulgar'] } : word,
    )
    const { engine } = setup(words)
    await engine.addWord(LEARNER_ID, 15, { known: false }, NOW)
    await engine.addWord(LEARNER_ID, 16, { known: false }, NOW)

    const state = await engine.load(
      learner({ options: options({ hideVulgarAndOffensiveWords: true }) }),
    )

    expect(ids(state.todaysNewWords(NOW))).toEqual([16])
  })

  test('the batch path carries on into the next batch when the current one runs out', async () => {
    const { engine } = setup(wordsIn(3))
    await engine.applyStartingBatch(LEARNER_ID, 2, NOW)
    await engine.addWord(LEARNER_ID, 18, { known: true }, NOW)

    const today = (await engine.load(learner({ dailyNewWordLimit: 12 }))).todaysNewWords(NOW)

    expect(ids(today)).toEqual([11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23])
  })

  test('words already introduced today (UTC) take their slots; earlier days are not new again', async () => {
    const { engine } = setup(wordsIn(2), [
      reviewState(1, '2026-11-27T23:59:59.000Z'),
      reviewState(2, '2026-11-28T00:00:00.000Z'),
      reviewState(3, '2026-11-28T09:00:00.000Z'),
    ])
    for (const wordId of [1, 2, 3]) {
      await engine.addWord(LEARNER_ID, wordId, { known: false }, new Date('2026-11-27T12:00:00Z'))
    }
    await engine.addWord(LEARNER_ID, 15, { known: false }, new Date('2026-11-27T13:00:00Z'))

    const today = (await engine.load(learner({ dailyNewWordLimit: 4 }))).todaysNewWords(NOW)

    expect(ids(today)).toEqual([2, 3, 15, 4])
  })

  test('a word introduced today and then marked known gives its slot back', async () => {
    const { engine } = setup(wordsIn(2), [reviewState(1, '2026-11-28T08:00:00.000Z')])
    await engine.addWord(LEARNER_ID, 1, { known: false }, new Date('2026-11-28T07:00:00Z'))
    await engine.addWord(LEARNER_ID, 1, { known: true }, new Date('2026-11-28T09:00:00Z'))

    const today = (await engine.load(learner({ dailyNewWordLimit: 2 }))).todaysNewWords(NOW)

    expect(ids(today)).toEqual([2, 3])
  })

  test('a hidden word introduced today is left out once the learner hides such words, and gives its slot back', async () => {
    const words = wordsIn(2).map((word) =>
      word.id === 1 ? { ...word, usageLabels: ['offensive'] } : word,
    )
    const { engine } = setup(words, [reviewState(1, '2026-11-28T08:00:00.000Z')])
    await engine.addWord(LEARNER_ID, 1, { known: false }, new Date('2026-11-28T07:00:00Z'))

    const hiding = await engine.load(
      learner({
        dailyNewWordLimit: 2,
        options: options({ batchPath: true, hideVulgarAndOffensiveWords: true }),
      }),
    )
    const plain = await engine.load(learner({ dailyNewWordLimit: 2 }))

    expect(ids(hiding.todaysNewWords(NOW))).toEqual([2, 3])
    expect(ids(plain.todaysNewWords(NOW))).toEqual([1, 2])
  })

  test('a hand-added word outside every batch (no rank) is fed like any other', async () => {
    const unranked = { batch: null, id: 100, rank: null }
    const { engine } = setup([...wordsIn(2), unranked])
    await engine.addWord(LEARNER_ID, 100, { known: false }, NOW)

    const today = (await engine.load(learner({ dailyNewWordLimit: 3 }))).todaysNewWords(NOW)

    expect(today.map((entry) => [entry.word.id, entry.source])).toEqual([
      [100, 'vocabulary'],
      [1, 'batch-path'],
      [2, 'batch-path'],
    ])
  })

  test('a visitor gets none', async () => {
    const { engine } = setup()

    const state = await engine.load({
      currentBatch: 1,
      kind: 'visitor',
      options: options({ batchPath: true }),
    })

    expect(state.todaysNewWords(NOW)).toEqual([])
  })
})

describe("today's new words on the exam path", () => {
  test('hand-added words first, then list words not yet in the vocabulary, most frequent first, under the limit', async () => {
    const words = wordsIn(3).map((word) => (word.id === 9 ? { ...word, usageLabels: ['vulgar'] } : word))
    const { engine, vocabulary } = setup(words, [reviewState(27, '2026-11-20T08:00:00.000Z')])
    await engine.addWord(LEARNER_ID, 2, { known: false }, new Date('2026-11-27T08:00:00Z'))
    // Known, retired, hidden, and removed from the vocabulary with its review cards kept: all skipped.
    await engine.addWord(LEARNER_ID, 21, { known: true }, NOW)
    await vocabulary.add(LEARNER_ID, { addedAt: NOW, addedHow: 'exam-path', known: false, retired: true, wordId: 14 })

    const state = await engine.load(
      learner({
        dailyNewWordLimit: 4,
        examPath: [25, 21, 9, 14, 27, 30, 12, 2, 404],
        options: options({ batchPath: true, hideVulgarAndOffensiveWords: true }),
      }),
    )

    expect(state.todaysNewWords(NOW).map((entry) => [entry.word.id, entry.source])).toEqual([
      [2, 'vocabulary'],
      [12, 'exam-path'],
      [25, 'exam-path'],
      [30, 'exam-path'],
    ])
  })

  test('a list word introduced earlier today keeps its slot and its source', async () => {
    const { engine, vocabulary } = setup(wordsIn(3), [reviewState(25, '2026-11-28T08:00:00.000Z')])
    await vocabulary.add(LEARNER_ID, {
      addedAt: new Date('2026-11-28T08:00:00Z'),
      addedHow: 'exam-path',
      known: false,
      retired: false,
      wordId: 25,
    })

    const today = (await engine.load(learner({ dailyNewWordLimit: 2, examPath: [25, 30] }))).todaysNewWords(NOW)

    expect(today.map((entry) => [entry.word.id, entry.source])).toEqual([
      [25, 'exam-path'],
      [30, 'exam-path'],
    ])
  })

  test('once every list word is in the vocabulary, the batch path goes on', async () => {
    const { engine } = setup(wordsIn(2))
    await engine.addWord(LEARNER_ID, 15, { known: true }, NOW)

    const today = (await engine.load(learner({ dailyNewWordLimit: 3, examPath: [15, 16] }))).todaysNewWords(NOW)

    expect(today.map((entry) => [entry.word.id, entry.source])).toEqual([
      [16, 'exam-path'],
      [1, 'batch-path'],
      [2, 'batch-path'],
    ])
  })
})

describe('words outside every batch (no rank)', () => {
  const unranked = { batch: null, id: 100, rank: null }

  test('count for no batch: progress, current batch and the starting batch leave them out', async () => {
    const { engine } = setup([...wordsIn(2), unranked])
    await engine.addWord(LEARNER_ID, 100, { known: true }, NOW)

    expect(await engine.applyStartingBatch(LEARNER_ID, 3, NOW)).toBe(20)
    const state = await engine.load(learner())

    expect(state.batchProgress()).toEqual([
      { batch: 1, inVocabulary: 10, learnt: 10, total: 10 },
      { batch: 2, inVocabulary: 10, learnt: 10, total: 10 },
    ])
    expect(state.currentBatch()).toBeNull()
    expect(state.entryOf(100)).toMatchObject({ known: true, stage: 'learnt' })
  })
})

describe('the learning stage', () => {
  test('a word in review is learnt once its stability reaches 21 days', async () => {
    const { engine } = setup(wordsIn(1), [
      reviewState(1, '2026-10-01T00:00:00Z', 20.9),
      reviewState(2, '2026-10-01T00:00:00Z', 21),
    ])
    await engine.addWord(LEARNER_ID, 1, { known: false }, NOW)
    await engine.addWord(LEARNER_ID, 2, { known: false }, NOW)

    const state = await engine.load(learner())

    expect(state.entryOf(1)?.stage).toBe('learning')
    expect(state.entryOf(2)?.stage).toBe('learnt')
  })
})

describe("one word's place in the vocabulary", () => {
  test('is read without loading the whole learner state', async () => {
    const { engine } = setup(wordsIn(1), [reviewState(2, '2026-10-01T00:00:00Z', 30)])
    await engine.addWord(LEARNER_ID, 1, { known: true }, NOW)
    await engine.addWord(LEARNER_ID, 2, { known: false }, NOW)

    expect(await engine.entryOf(LEARNER_ID, 1)).toMatchObject({ known: true, stage: 'learnt' })
    expect(await engine.entryOf(LEARNER_ID, 2)).toMatchObject({ known: false, stage: 'learnt' })
    expect(await engine.entryOf(LEARNER_ID, 3)).toBeNull()
  })
})
