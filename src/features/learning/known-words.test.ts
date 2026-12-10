import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from './in-memory'
import type { IndexWord, VocabularyEntry } from './types'

const NOW = new Date('2026-11-28T10:00:00.000Z')
const LEARNER_ID = 7
const options = { ...defaultLearningSetup.options, comprehensibleInput: true }

/** Ten words in each of five batches: ids 1–50 in rank order; word 99 has no batch (made in the CMS). */
const words: IndexWord[] = [
  ...Array.from({ length: 50 }, (_, index) => ({ batch: Math.floor(index / 10) + 1, id: index + 1, rank: index + 1 })),
  { batch: null, id: 99, rank: null },
]

function entry(wordId: number, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry {
  return { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: false, wordId, ...overrides }
}

function engineWith(entries: VocabularyEntry[], stabilities: Record<number, number> = {}) {
  const vocabulary = new InMemoryVocabularyRepository()
  for (const item of entries) void vocabulary.add(LEARNER_ID, item)
  return new LearningEngine({
    content: new InMemoryContentIndex(words),
    reviews: new InMemoryReviewStates({
      [LEARNER_ID]: Object.entries(stabilities).map(([wordId, stabilityDays]) => ({
        introducedAt: NOW,
        stabilityDays,
        wordId: Number(wordId),
      })),
    }),
    vocabulary,
  })
}

describe('the words a learner knows (comprehensible input judges sentences against them)', () => {
  test('a learner knows every word in their vocabulary, at any learning stage, known words included', async () => {
    const engine = engineWith(
      [entry(3), entry(12, { known: true }), entry(41, { addedHow: 'batch-path' }), entry(99)],
      { 3: 1, 41: 30 },
    )
    const state = await engine.load({ dailyNewWordLimit: 20, id: LEARNER_ID, kind: 'learner', options })

    expect([...state.knownWordIds()].sort((a, b) => a - b)).toEqual([3, 12, 41, 99])
  })

  test('a retired word no longer counts: sentences now link its successor', async () => {
    const engine = engineWith([entry(3), entry(4, { retired: true }), entry(5, { known: true, retired: true })])
    const state = await engine.load({ dailyNewWordLimit: 20, id: LEARNER_ID, kind: 'learner', options })

    expect([...state.knownWordIds()]).toEqual([3])
  })

  test('a visitor with current batch 3 knows the words of batches 1 to 3', async () => {
    const state = await engineWith([]).load({ currentBatch: 3, kind: 'visitor', options })

    expect([...state.knownWordIds()].sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, index) => index + 1))
  })
})
