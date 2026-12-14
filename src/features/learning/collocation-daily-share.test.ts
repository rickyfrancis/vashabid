import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import type { CollocationPair } from './collocation-cards'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryCollocationPairs,
  InMemoryContentIndex,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import type { LearnerContext } from './types'

// Collocation cards (#88) take at most half of the daily new words: a day
// brings min(cap, floor(limit / 2)) new collocation cards, and the words the
// rest. Twenty pairs of known words (k and k + 20) wait, and thirty words
// added from their pages (41–70).

const NOW = new Date('2026-12-01T09:00:00.000Z')
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

const pairs: CollocationPair[] = Array.from({ length: 20 }, (_, index) => ({
  count: 100 - index,
  example: null,
  grammaticalCase: null,
  kind: 'collocation',
  partnerId: index + 21,
  partnerWordType: 'noun',
  pattern: 'verb-object',
  phrase: null,
  score: null,
  wordId: index + 1,
  wordType: 'verb',
}))

async function setup() {
  const vocabulary = new InMemoryVocabularyRepository()
  await vocabulary.addMany(
    LEARNER_ID,
    Array.from({ length: 70 }, (_, index) => ({
      addedAt: new Date(NOW.getTime() - 60_000 + index),
      addedHow: 'added-from-page' as const,
      known: index < 40,
      retired: false,
      wordId: index + 1,
    })),
  )
  return new ReviewEngine({
    cards: new InMemoryReviewCards(),
    collocations: new InMemoryCollocationPairs(pairs),
    content: new InMemoryContentIndex(Array.from({ length: 70 }, (_, index) => ({ batch: 1, id: index + 1, rank: index + 1 }))),
    facts: new InMemoryCardFacts([]),
    scheduler: new FakeScheduler(),
    vocabulary,
  })
}

const learner = (dailyNewWordLimit: number, cap: number): Learner => ({
  dailyNewWordLimit,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, collocationCards: true, dailyNewCollocationCardLimit: cap },
})

async function firstDay(dailyNewWordLimit: number, cap: number) {
  const engine = await setup()
  const preview = await engine.preview(learner(dailyNewWordLimit, cap), NOW)
  const { cards } = await engine.start(learner(dailyNewWordLimit, cap), NOW)
  return {
    collocationCards: cards.filter((card) => card.cardType === 'collocation').length,
    newWords: cards.filter((card) => card.cardType === 'meaning').length,
    preview,
  }
}

describe('collocation cards take at most half of the daily new words', () => {
  test('a cap of 20 with a limit of 20: 10 collocation cards and 10 words', async () => {
    const day = await firstDay(20, 20)

    expect(day).toMatchObject({ collocationCards: 10, newWords: 10 })
    expect(day.preview).toMatchObject({ newCollocationCards: 10, newWords: 10 })
  })

  test('a cap of 5 with a limit of 20: 5 collocation cards and 15 words', async () => {
    expect(await firstDay(20, 5)).toMatchObject({ collocationCards: 5, newWords: 15 })
  })

  test('a limit of 1: no collocation card, 1 word', async () => {
    expect(await firstDay(1, 5)).toMatchObject({ collocationCards: 0, newWords: 1 })
  })
})
