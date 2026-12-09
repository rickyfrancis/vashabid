import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from './in-memory'
import type { IndexWord, LearnerContext, VocabularyEntry } from './types'

const NOW = new Date('2026-12-01T09:00:00.000Z')
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

const learner: Learner = {
  dailyNewWordLimit: 20,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: true },
}

function wordsIn(batches: number, perBatch = 10): IndexWord[] {
  return Array.from({ length: batches * perBatch }, (_, index) => ({
    batch: Math.floor(index / perBatch) + 1,
    id: index + 1,
    rank: index + 1,
  }))
}

function entry(wordId: number, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry {
  return { addedAt: NOW, addedHow: 'batch-path', known: false, retired: false, wordId, ...overrides }
}

describe("retired words leave the engine's answers", () => {
  test('a retired word counts for no batch progress, so its batch stays the current batch', async () => {
    const vocabulary = new InMemoryVocabularyRepository()
    for (let id = 1; id <= 10; id += 1) await vocabulary.add(LEARNER_ID, entry(id, { known: true, retired: id === 4 }))
    const engine = new LearningEngine({
      content: new InMemoryContentIndex(wordsIn(2)),
      reviews: new InMemoryReviewStates(),
      vocabulary,
    })

    const state = await engine.load(learner)

    expect(state.progressOf(1)).toEqual({ batch: 1, inVocabulary: 9, total: 10 })
    expect(state.currentBatch()).toBe(1)
    // Its entry is still there, so the batch path does not offer the word again.
    expect(state.todaysNewWords(NOW).map(({ word }) => word.id)).toEqual(
      Array.from({ length: 10 }, (_, index) => index + 11),
    )
  })
})
