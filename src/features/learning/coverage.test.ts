import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from './in-memory'
import type { IndexWord, LearnerContext, VocabularyEntry, WordReviewState } from './types'

const NOW = new Date('2026-11-28T10:00:00.000Z')
const LEARNER_ID = 7

const learner: LearnerContext = {
  dailyNewWordLimit: 20,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: true },
}

/** Words 1–4 with their coverage shares (% of spoken and of written tokens). */
const words: IndexWord[] = [
  { batch: 1, coverageShareSpoken: 4, coverageShareWritten: 3, id: 1, rank: 1 },
  { batch: 1, coverageShareSpoken: 2.5, coverageShareWritten: 1.5, id: 2, rank: 2 },
  { batch: 1, coverageShareSpoken: 1, coverageShareWritten: 2, id: 3, rank: 3 },
  { batch: 1, coverageShareSpoken: 0.5, coverageShareWritten: null, id: 4, rank: 4 },
]

function entry(wordId: number, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry {
  return { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: false, wordId, ...overrides }
}

async function stateWith(entries: VocabularyEntry[], reviews: WordReviewState[] = []) {
  const vocabulary = new InMemoryVocabularyRepository()
  for (const item of entries) await vocabulary.add(LEARNER_ID, item)
  const engine = new LearningEngine({
    content: new InMemoryContentIndex(words),
    reviews: new InMemoryReviewStates({ [LEARNER_ID]: reviews }),
    vocabulary,
  })
  return engine.load(learner)
}

const solid = (wordId: number): WordReviewState => ({ introducedAt: NOW, stabilityDays: 30, wordId })
const shaky = (wordId: number): WordReviewState => ({ introducedAt: NOW, stabilityDays: 3, wordId })

describe('coverage', () => {
  test('seen sums the shares of every vocabulary word; learnt only those of learnt words', async () => {
    const state = await stateWith(
      [entry(1, { known: true }), entry(2), entry(4)],
      [solid(2), shaky(4)],
    )

    const coverage = state.coverage()

    expect(coverage?.seen.spoken).toBeCloseTo(7)
    expect(coverage?.seen.written).toBeCloseTo(4.5)
    expect(coverage?.learnt.spoken).toBeCloseTo(6.5)
    expect(coverage?.learnt.written).toBeCloseTo(4.5)
  })

  test('leaves retired words out of seen and learnt', async () => {
    const state = await stateWith(
      [entry(1, { known: true, retired: true }), entry(2, { retired: true }), entry(3)],
      [solid(2), solid(3)],
    )

    expect(state.coverage()).toEqual({
      learnt: { spoken: 1, written: 2 },
      seen: { spoken: 1, written: 2 },
    })
  })

  test('is nothing for an empty vocabulary', async () => {
    expect((await stateWith([])).coverage()).toEqual({
      learnt: { spoken: 0, written: 0 },
      seen: { spoken: 0, written: 0 },
    })
  })

  test('is null for a visitor', async () => {
    const engine = new LearningEngine({
      content: new InMemoryContentIndex(words),
      reviews: new InMemoryReviewStates(),
      vocabulary: new InMemoryVocabularyRepository(),
    })
    const state = await engine.load({ currentBatch: 2, kind: 'visitor', options: learner.options })

    expect(state.coverage()).toBeNull()
  })
})
