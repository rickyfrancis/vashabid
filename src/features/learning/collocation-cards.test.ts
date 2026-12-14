import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import type { CollocationPair } from './collocation-cards'
import { LearningEngine } from './engine'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryCollocationPairs,
  InMemoryContentIndex,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import type { ReviewCard } from './review-types'
import type { IndexWord, LearnerContext } from './types'

// Collocation cards (#88, option 2), at the review engine's seam: in-memory
// repositories, the fake scheduler, a fixed clock.

const NOW = new Date('2026-12-01T09:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** Batch 1: Angst (1), haben (2), vor (3), Entscheidung (4), treffen (5), gehen (6), zu (7), nach (8); batch 2: 9–16. */
const words: IndexWord[] = Array.from({ length: 16 }, (_, index) => ({
  batch: index < 8 ? 1 : 2,
  id: index + 1,
  rank: index + 1,
}))

const pair = (
  wordId: number,
  partnerId: number,
  count: number,
  overrides: Partial<CollocationPair> = {},
): CollocationPair => ({
  count,
  example: null,
  grammaticalCase: null,
  kind: 'collocation',
  partnerId,
  partnerWordType: 'noun',
  pattern: 'verb-object',
  phrase: null,
  score: null,
  wordId,
  wordType: 'verb',
  ...overrides,
})

/** Wörter's pairs among batch 1, in no particular order: strength (sentences together) decides. */
const pairs: CollocationPair[] = [
  pair(2, 1, 1687), // Angst haben
  pair(1, 3, 120, { kind: 'fixed-preposition', grammaticalCase: 'dative', partnerWordType: 'preposition', pattern: null, phrase: 'die Angst vor + Dat', wordType: 'noun' }),
  pair(5, 4, 900), // eine Entscheidung treffen
  pair(6, 7, 2803, { partnerWordType: 'preposition', pattern: 'verb-preposition', grammaticalCase: 'dative' }),
  pair(6, 8, 1897, { partnerWordType: 'preposition', pattern: 'verb-preposition', grammaticalCase: 'dative' }),
  // The same pair from the other word's side: one card per pair.
  pair(7, 6, 10, { partnerWordType: 'verb', pattern: 'verb-preposition', wordType: 'preposition' }),
  // A partner outside the vocabulary.
  pair(2, 9, 5000),
]

function learner(review: Partial<ReviewCardOptions> = {}, overrides: Partial<Learner> = {}): Learner {
  return {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: { ...defaultLearningSetup.options },
    review: { ...defaultReviewCardOptions, collocationCards: true, ...review },
    ...overrides,
  }
}

async function setup(
  inVocabulary: number[] = [1, 2, 3, 4, 5, 6, 7, 8],
  { known = true, wordPairs = pairs }: { known?: boolean; wordPairs?: CollocationPair[] } = {},
) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  const content = new InMemoryContentIndex(words)
  await vocabulary.addMany(
    LEARNER_ID,
    inVocabulary.map((wordId) => ({
      addedAt: new Date(NOW.getTime() - 30 * DAY),
      addedHow: 'added-from-page' as const,
      // Known words take no slot of the daily new-word limit: only collocation cards are new.
      known,
      retired: false,
      wordId,
    })),
  )
  const review = new ReviewEngine({
    cards,
    collocations: new InMemoryCollocationPairs(wordPairs),
    content,
    facts: new InMemoryCardFacts([]),
    scheduler: new FakeScheduler(),
    vocabulary,
  })
  return { cards, learning: new LearningEngine({ content, reviews: cards, vocabulary }), review, vocabulary }
}

const pairsOf = (cards: ReviewCard[]) =>
  cards.filter((card) => card.cardType === 'collocation').map((card) => `${card.wordId}-${card.partnerId}:${card.gapped}`)

describe('collocation cards', () => {
  test('a pair whose words are both in the vocabulary gets one collocation card, strongest pairs first', async () => {
    const { review } = await setup()

    const session = await review.start(learner(), NOW)

    // Ordered by sentences together: gehen zu, gehen nach, Angst haben, Entscheidung treffen, Angst vor.
    // The word is the pair's lower id; the gapped one is the preposition, else the verb.
    expect(pairsOf(session.cards)).toEqual(['6-7:partner', '6-8:partner', '1-2:partner', '4-5:partner', '1-3:partner'])
    expect(session.cards.every((card) => card.scheduling.state === 'new')).toBe(true)
  })
})

describe('the daily cap', () => {
  test('new collocation cards per UTC day stay within the cap; the next day brings the next pairs', async () => {
    const { review } = await setup()

    const first = await review.start(learner({ dailyNewCollocationCardLimit: 2 }), NOW)
    const again = await review.start(learner({ dailyNewCollocationCardLimit: 2 }), new Date(NOW.getTime() + 60 * 1000))
    const nextDay = await review.start(learner({ dailyNewCollocationCardLimit: 2 }), new Date(NOW.getTime() + DAY))

    expect(pairsOf(first.cards)).toEqual(['6-7:partner', '6-8:partner'])
    expect(pairsOf(again.cards)).toEqual(['6-7:partner', '6-8:partner'])
    expect(pairsOf(nextDay.cards)).toEqual(['6-7:partner', '6-8:partner', '1-2:partner', '4-5:partner'])
  })

  test('each new collocation card takes a slot of the daily new-word limit: collocation cards first, within the cap and half the limit; the words get the rest', async () => {
    // Four words in the vocabulary still to learn, four known; the limit is five a day.
    const { cards, learning, review, vocabulary } = await setup([1, 2, 6, 7])
    await vocabulary.addMany(
      LEARNER_ID,
      [3, 4, 5, 8].map((wordId) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: false, retired: false, wordId })),
    )
    const limited = learner({ dailyNewCollocationCardLimit: 3 }, { dailyNewWordLimit: 5 })

    // At most half of the five (two), though the cap is three; the words get the other three.
    expect(await review.preview(limited, NOW)).toMatchObject({ newCollocationCards: 2, newWords: 3 })
    const first = await review.start(limited, NOW)

    expect(pairsOf(first.cards)).toEqual(['6-7:partner', '6-8:partner'])
    expect(first.cards.filter((card) => card.cardType === 'meaning').map((card) => card.wordId)).toEqual([3, 4, 5])
    expect(await review.preview(limited, new Date(NOW.getTime() + 60 * 1000))).toMatchObject({ newCollocationCards: 0, newWords: 0 })

    // Next day: the next two pairs, and the word left.
    const nextDay = new Date(NOW.getTime() + DAY)
    const second = await review.start(limited, nextDay)
    expect(pairsOf(await cards.findCollocationCards(LEARNER_ID))).toEqual([
      '6-7:partner',
      '6-8:partner',
      '1-2:partner',
      '4-5:partner',
    ])
    // 3, 4 and 5 from yesterday, unanswered; 8 new today.
    expect(second.cards.filter((card) => card.cardType === 'meaning').map((card) => card.wordId)).toEqual([3, 4, 5, 8])
    // A collocation card is about a pair, never a word: it introduces no word and makes no word's cards.
    expect((await learning.load(limited)).hasReviewCards(1)).toBe(false)
  })

  test('switching collocation cards off the same day gives no slot back: the day stays within the limit', async () => {
    const { learning, review, vocabulary } = await setup([1, 2, 6, 7])
    await vocabulary.addMany(
      LEARNER_ID,
      [3, 4, 5, 8].map((wordId) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: false, retired: false, wordId })),
    )
    const on = learner({ dailyNewCollocationCardLimit: 1 }, { dailyNewWordLimit: 4 })
    const off = learner({ collocationCards: false }, { dailyNewWordLimit: 4 })

    // One collocation card and three words: the limit of four.
    const first = await review.start(on, NOW)
    expect(pairsOf(first.cards)).toEqual(['6-7:partner'])
    expect(first.cards.filter((card) => card.cardType === 'meaning').map((card) => card.wordId)).toEqual([3, 4, 5])

    // Off, later that day: the collocation card made today still took its slot, so no fourth word.
    const later = new Date(NOW.getTime() + 60 * 60 * 1000)
    expect(await review.preview(off, later)).toMatchObject({ newWords: 0 })
    await review.start(off, later)
    expect((await learning.load(off)).hasReviewCards(8)).toBe(false)

    // On again: the collocation card is back, and the day still brought four new cards.
    const again = await review.start(on, new Date(later.getTime() + 60 * 1000))
    expect(pairsOf(again.cards)).toEqual(['6-7:partner'])
    expect(again.cards.filter((card) => card.cardType === 'meaning').map((card) => card.wordId)).toEqual([3, 4, 5])
  })

  test('with the batch path filling the limit, collocation cards still get their slots', async () => {
    // Batch 1 known (its pairs in the vocabulary); the batch path brings batch 2.
    const { review } = await setup()
    const pathLearner = learner(
      { dailyNewCollocationCardLimit: 2 },
      { dailyNewWordLimit: 4, options: { ...defaultLearningSetup.options, batchPath: true } },
    )

    const session = await review.start(pathLearner, NOW)

    expect(session.cards.filter((card) => card.cardType === 'collocation')).toHaveLength(2)
    expect(session.cards.filter((card) => card.cardType === 'meaning')).toHaveLength(2)
  })
})

describe('switching collocation cards', () => {
  test('off: none are made; switched off they stay out, their schedules kept; on again they come back', async () => {
    const { cards, review } = await setup()
    const off = learner({ collocationCards: false })

    expect(pairsOf((await review.start(off, NOW)).cards)).toEqual([])
    expect(await review.preview(off, NOW)).toEqual({ dueCards: 0, newWords: 0 })

    const [card] = (await review.start(learner({ dailyNewCollocationCardLimit: 1 }), NOW)).cards
    expect(await review.start(off, NOW)).toMatchObject({ cards: [] })
    expect(await review.answer(off, { cardId: card.id, rating: 'good', reps: 0, wordId: card.wordId }, NOW)).toEqual({
      status: 'not-found',
    })
    expect((await cards.findCard(LEARNER_ID, card.id))?.scheduling).toEqual(card.scheduling)

    expect(pairsOf((await review.start(learner({ dailyNewCollocationCardLimit: 1 }), NOW)).cards)).toEqual(['6-7:partner'])
  })
})

describe('a collocation card and its words', () => {
  test('is answered like any card, its words known or not', async () => {
    const { cards, review } = await setup()
    const [card] = (await review.start(learner({ dailyNewCollocationCardLimit: 1 }), NOW)).cards

    const outcome = await review.answer(learner(), { cardId: card.id, rating: 'good', reps: 0, wordId: card.wordId }, NOW)

    expect(outcome).toMatchObject({ scheduling: { reps: 1, stability: 2, state: 'review' }, status: 'answered' })
    expect(cards.logOf(LEARNER_ID)).toHaveLength(1)
    expect(await review.preview(learner({ dailyNewCollocationCardLimit: 1 }), NOW)).toEqual({
      dueCards: 0,
      newCollocationCards: 0,
      newWords: 0,
    })
  })

  test('retires with either word: it no longer comes up and an answer to it is not found', async () => {
    const { review, vocabulary } = await setup()
    const session = await review.start(learner({ dailyNewCollocationCardLimit: 2 }), NOW)
    const gehenZu = session.cards.find((card) => card.wordId === 6 && card.partnerId === 7)!
    // A later Wörter import archived "zu": the learner's entry is retired (#41).
    vocabulary.removeWhere(LEARNER_ID, 7, () => true)
    await vocabulary.add(LEARNER_ID, { addedAt: NOW, addedHow: 'added-from-page', known: true, retired: true, wordId: 7 })

    const later = await review.start(learner({ dailyNewCollocationCardLimit: 2 }), NOW)

    expect(pairsOf(later.cards)).toEqual(['6-8:partner'])
    expect(
      await review.answer(learner(), { cardId: gehenZu.id, rating: 'good', reps: 0, wordId: gehenZu.wordId }, NOW),
    ).toEqual({ status: 'not-found' })
  })

  test('a removed or hidden word takes its pairs out too', async () => {
    const hiddenWords = words.map((word) => (word.id === 8 ? { ...word, usageLabels: ['vulgar'] } : word))
    const vocabulary = new InMemoryVocabularyRepository()
    const cards = new InMemoryReviewCards()
    await vocabulary.addMany(
      LEARNER_ID,
      [1, 2, 3, 6, 7, 8].map((wordId) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: true, retired: false, wordId })),
    )
    const review = new ReviewEngine({
      cards,
      collocations: new InMemoryCollocationPairs(pairs),
      content: new InMemoryContentIndex(hiddenWords),
      facts: new InMemoryCardFacts([]),
      scheduler: new FakeScheduler(),
      vocabulary,
    })
    const hiding = learner({}, { options: { ...defaultLearningSetup.options, hideVulgarAndOffensiveWords: true } })

    await review.start(learner(), NOW)
    vocabulary.removeWhere(LEARNER_ID, 3, () => true)

    expect(pairsOf((await review.start(hiding, NOW)).cards)).toEqual(['6-7:partner', '1-2:partner'])
  })

  test('a pair Wörter no longer has (removed, or now weak) takes its card out of the preview and the session', async () => {
    const wordPairs = [...pairs]
    const { review } = await setup([1, 2], { wordPairs })
    const [angstHaben] = (await review.start(learner(), NOW)).cards
    expect(angstHaben.cardType).toBe('collocation')

    // A later import drops Angst haben (or marks it weak: the port no longer gives it).
    wordPairs.splice(wordPairs.findIndex((entry) => entry.wordId === 2 && entry.partnerId === 1), 1)
    const later = new Date(NOW.getTime() + 60 * 1000)

    expect(await review.preview(learner(), later)).toMatchObject({ dueCards: 0, newCollocationCards: 0 })
    expect((await review.start(learner(), later)).cards).toEqual([])
  })
})
