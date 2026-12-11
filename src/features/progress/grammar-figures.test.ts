import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from '@/features/learning/engine'
import { GrammarPathEngine } from '@/features/learning/grammar-path'
import { InMemoryGrammarIndex, InMemoryGrammarProgress } from '@/features/learning/grammar-path-in-memory'
import type { GrammarIndexTopic } from '@/features/learning/grammar-path-types'
import {
  InMemoryContentIndex,
  InMemoryReviewStates,
  InMemoryVocabularyRepository,
} from '@/features/learning/in-memory'
import type { IndexWord, LearnerContext } from '@/features/learning/types'

const NOW = new Date('2026-12-11T10:00:00.000Z')
const LEARNER_ID = 7

const WORDS: IndexWord[] = Array.from({ length: 20 }, (_, index) => ({ batch: 1, id: index + 1, rank: index + 1 }))

/** Grammar path off: the progress view counts topics whichever learning options are on. */
const learner: LearnerContext = {
  dailyNewWordLimit: 20,
  id: LEARNER_ID,
  kind: 'learner',
  options: defaultLearningSetup.options,
}

const tenSentences = (wordIds: number[]) =>
  Array.from({ length: 10 }, (_, index) => ({ id: index + 1, wordIds }))

function topic(overrides: Partial<GrammarIndexTopic> & { id: number }): GrammarIndexTopic {
  return { exercises: [], firstBatch: 1, prerequisites: [], sentences: [], ...overrides }
}

describe('grammar topics ready and done', () => {
  test('counts the topics, those ready (by #39’s rule) and those done (by exercises or marked)', async () => {
    const vocabulary = new InMemoryVocabularyRepository()
    await vocabulary.addMany(
      LEARNER_ID,
      [1, 2].map((wordId) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: true, retired: false, wordId })),
    )
    const progress = new InMemoryGrammarProgress()
    const grammar = new GrammarPathEngine({
      grammar: new InMemoryGrammarIndex([
        // Ready, and done by its one exercise answered right.
        topic({ exercises: [{ grading: 'exact', id: 11 }], id: 1, sentences: tenSentences([1, 2]) }),
        // Ready, not done.
        topic({ id: 2, sentences: tenSentences([1]) }),
        // Not ready: its sentences use a word beyond the vocabulary; marked done all the same.
        topic({ id: 3, sentences: tenSentences([1, 15]) }),
        // Not ready: builds on topic 3.
        topic({ id: 4, prerequisites: [3], sentences: tenSentences([2]) }),
      ]),
      progress,
    })
    await grammar.recordAttempt(
      LEARNER_ID,
      { attemptId: 'a', correct: true, exerciseId: 11, grading: 'exact', items: [true] },
      NOW,
    )
    await grammar.setDoneMark(LEARNER_ID, 3, true)
    const engine = new LearningEngine({
      content: new InMemoryContentIndex(WORDS),
      reviews: new InMemoryReviewStates(),
      vocabulary,
    })

    const state = await grammar.load(await engine.load(learner))

    expect(state.topicCounts()).toEqual({ done: 2, ready: 2, topics: 4 })
  })
})
