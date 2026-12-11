import { describe, expect, test } from 'vitest'

import { defaultLearningSetup, type LearningOptions } from '@/features/learning-options/options'
import { LearningEngine } from '@/features/learning/engine'
import {
  InMemoryContentIndex,
  InMemoryReviewStates,
  InMemoryVocabularyRepository,
} from '@/features/learning/in-memory'
import type { IndexWord, LearnerContext, VocabularyEntry, WordReviewState } from '@/features/learning/types'

const NOW = new Date('2026-12-11T10:00:00.000Z')
const LEARNER_ID = 7

function learner(options: Partial<LearningOptions> = {}): LearnerContext {
  return {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: { ...defaultLearningSetup.options, ...options },
  }
}

/** Words 1–20, 10 per batch, ids = ranks. */
const WORDS: IndexWord[] = Array.from({ length: 20 }, (_, index) => ({
  batch: Math.floor(index / 10) + 1,
  id: index + 1,
  rank: index + 1,
}))

function entry(wordId: number, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry {
  return { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: false, wordId, ...overrides }
}

const solid = (wordId: number): WordReviewState => ({ introducedAt: NOW, stabilityDays: 30, wordId })
const shaky = (wordId: number): WordReviewState => ({ introducedAt: NOW, stabilityDays: 2, wordId })

async function stateWith(
  entries: VocabularyEntry[],
  reviews: WordReviewState[] = [],
  { options = {}, words = WORDS }: { options?: Partial<LearningOptions>; words?: IndexWord[] } = {},
) {
  const vocabulary = new InMemoryVocabularyRepository()
  for (const item of entries) await vocabulary.add(LEARNER_ID, item)
  const engine = new LearningEngine({
    content: new InMemoryContentIndex(words),
    reviews: new InMemoryReviewStates({ [LEARNER_ID]: reviews }),
    vocabulary,
  })
  return engine.load(learner(options))
}

describe('vocabulary size by learning stage', () => {
  test('counts words learning, learnt (solidly remembered) and known; retired words apart', async () => {
    const state = await stateWith(
      [
        entry(1, { known: true }),
        entry(2, { known: true }),
        entry(3),
        entry(4),
        entry(5),
        entry(6, { retired: true }),
        entry(7, { known: true, retired: true }),
      ],
      [solid(3), shaky(4), solid(6)],
    )

    expect(state.vocabularyByStage()).toEqual({ known: 2, learning: 2, learnt: 1, retired: 2 })
  })

  test('an empty vocabulary has nothing at any stage', async () => {
    const state = await stateWith([])

    expect(state.vocabularyByStage()).toEqual({ known: 0, learning: 0, learnt: 0, retired: 0 })
  })
})
