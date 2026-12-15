import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import type { CollocationPair } from './collocation-cards'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryCollocationPairs,
  InMemoryContentIndex,
  InMemoryPresentForms,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import type { LearnerContext } from './types'

// The slots form cards (#93) and collocation cards (#88) share: together at
// most half of the daily new words, each within its own limit, taking turns.
// Twenty pairs of known words (k and k + 20) wait, twenty verbs with a
// present change (41–60) came into review two days ago, and thirty words
// added from their pages (61–90) wait too.

const NOW = new Date('2026-12-10T09:00:00.000Z')
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

const pairs: CollocationPair[] = range(1, 20).map((id) => ({
  count: 100 - id,
  example: null,
  grammaticalCase: null,
  kind: 'collocation',
  partnerId: id + 20,
  partnerWordType: 'noun',
  pattern: 'verb-object',
  phrase: null,
  score: null,
  wordId: id,
  wordType: 'verb',
}))

const learner = (dailyNewWordLimit: number, review: Partial<ReviewCardOptions> = {}): Learner => ({
  dailyNewWordLimit,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: {
    ...defaultReviewCardOptions,
    collocationCards: true,
    dailyNewCollocationCardLimit: 50,
    dailyNewFormCardLimit: 50,
    formCards: true,
    ...review,
  },
})

async function setup({ wordPairs = pairs }: { wordPairs?: CollocationPair[] } = {}) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  await vocabulary.addMany(
    LEARNER_ID,
    range(1, 90).map((wordId) => ({
      addedAt: new Date(NOW.getTime() - 5 * DAY + wordId),
      addedHow: 'added-from-page' as const,
      known: wordId <= 40,
      retired: false,
      wordId,
    })),
  )
  const introduced = new Date(NOW.getTime() - 2 * DAY)
  await cards.addMany(
    LEARNER_ID,
    range(41, 60).map((wordId) => ({
      cardType: 'meaning' as const,
      createdAt: introduced,
      scheduling: scheduler.initialState(introduced),
      wordId,
    })),
  )
  const engine = new ReviewEngine({
    cards,
    collocations: new InMemoryCollocationPairs(wordPairs),
    content: new InMemoryContentIndex(range(1, 90).map((id) => ({ batch: 1, id, rank: id }))),
    facts: new InMemoryCardFacts([]),
    presentForms: new InMemoryPresentForms(range(41, 60).map((wordId) => ({ accepted: [['a'], ['b']], wordId }))),
    scheduler,
    vocabulary,
  })
  /** What the learner has been given since the two-days-ago words: cards per kind. */
  const made = async () => ({
    collocation: (await cards.findCollocationCards(LEARNER_ID)).length,
    form: (await cards.findFormCards(LEARNER_ID)).length,
    words: (await cards.findByLearner(LEARNER_ID)).length - 20,
  })
  return { engine, made }
}

describe('form and collocation cards share at most half of the daily new words', () => {
  test('form cards alone: half of the limit, the words get the rest', async () => {
    const { engine, made } = await setup()

    await engine.start(learner(20, { collocationCards: false }), NOW)

    expect(await made()).toEqual({ collocation: 0, form: 10, words: 10 })
  })

  test('their own daily limit', async () => {
    const { engine, made } = await setup()

    await engine.start(learner(20, { collocationCards: false, dailyNewFormCardLimit: 3 }), NOW)

    expect(await made()).toEqual({ collocation: 0, form: 3, words: 17 })
  })

  test('both on: they take turns, collocation cards first', async () => {
    const even = await setup()
    await even.engine.start(learner(20), NOW)
    expect(await even.made()).toEqual({ collocation: 5, form: 5, words: 10 })

    const odd = await setup()
    await odd.engine.start(learner(10), NOW)
    expect(await odd.made()).toEqual({ collocation: 3, form: 2, words: 5 })
  })

  test("a kind with nothing left, or at its own limit, leaves its turns to the other", async () => {
    const onePair = await setup({ wordPairs: pairs.slice(0, 1) })
    await onePair.engine.start(learner(20), NOW)
    expect(await onePair.made()).toEqual({ collocation: 1, form: 9, words: 10 })

    const limited = await setup()
    await limited.engine.start(learner(20, { dailyNewFormCardLimit: 2 }), NOW)
    expect(await limited.made()).toEqual({ collocation: 8, form: 2, words: 10 })
  })

  test('with one slot a day neither starves: they take the days in turn', async () => {
    const { engine, made } = await setup()

    const perDay = []
    for (const day of [0, 1, 2, 3]) {
      await engine.start(learner(2), new Date(NOW.getTime() + day * DAY))
      const { collocation, form } = await made()
      perDay.push([collocation, form])
    }

    expect(perDay).toEqual([
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 2],
    ])
  })

  test('a limit of 1 makes neither', async () => {
    const { engine, made } = await setup()

    await engine.start(learner(1), NOW)

    expect(await made()).toEqual({ collocation: 0, form: 0, words: 1 })
  })

  test('later sessions that day make no more; the next day does', async () => {
    const { engine, made } = await setup()

    await engine.start(learner(20), NOW)
    await engine.start(learner(20), new Date(NOW.getTime() + MINUTE))
    expect(await made()).toEqual({ collocation: 5, form: 5, words: 10 })

    await engine.start(learner(20), new Date(NOW.getTime() + DAY))
    expect(await made()).toEqual({ collocation: 10, form: 10, words: 20 })
  })

  test("switching form cards off and on again the same day refunds no slot, for either kind or the words", async () => {
    const { engine, made } = await setup()
    await engine.start(learner(20, { collocationCards: false }), NOW)

    await engine.start(learner(20, { formCards: false }), new Date(NOW.getTime() + MINUTE))
    expect(await made()).toEqual({ collocation: 0, form: 10, words: 10 })

    await engine.start(learner(20), new Date(NOW.getTime() + 2 * MINUTE))
    expect(await made()).toEqual({ collocation: 0, form: 10, words: 10 })
  })

  test('the preview counts what the session makes, writing nothing', async () => {
    const { engine, made } = await setup()

    expect(await engine.preview(learner(10), NOW)).toEqual({
      dueCards: 20,
      newCollocationCards: 3,
      newFormCards: 2,
      newWords: 5,
    })
    expect(await made()).toEqual({ collocation: 0, form: 0, words: 0 })
    // With form cards off the preview is as it was.
    expect(await engine.preview(learner(10, { formCards: false }), NOW)).toEqual({
      dueCards: 20,
      newCollocationCards: 5,
      newWords: 5,
    })
  })
})
