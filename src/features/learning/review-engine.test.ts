import { describe, expect, test } from 'vitest'

import { defaultLearningSetup, type LearningOptions } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import type { CardFacts } from './review-types'
import type { IndexWord, LearnerContext } from './types'

const NOW = new Date('2026-12-01T09:00:00.000Z')
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

function options(on: Partial<LearningOptions> = {}): LearningOptions {
  return { ...defaultLearningSetup.options, ...on }
}

function learner(overrides: Partial<Learner> = {}): Learner {
  return {
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: options({ batchPath: true }),
    ...overrides,
  }
}

const plain = (wordId: number, wordType = 'adverb'): CardFacts => ({
  gender: null,
  irregular: false,
  partizip2: null,
  plural: null,
  pluralOnly: false,
  praeteritum: null,
  singularOnly: false,
  verbType: null,
  wordId,
  wordType,
})

/** Batch 1: ten words of every kind the cards tell apart; word ids 1–10 in rank order. */
const facts: CardFacts[] = [
  { ...plain(1, 'noun'), gender: 'der', plural: 'Männer' }, // der Mann
  { ...plain(2, 'verb'), irregular: true, partizip2: 'gegangen', praeteritum: 'ging', verbType: 'strong' }, // gehen
  { ...plain(3, 'verb'), partizip2: 'gemacht', praeteritum: 'machte', verbType: 'regular' }, // machen
  { ...plain(4, 'verb'), irregular: true, partizip2: 'gedacht', praeteritum: 'dachte', verbType: 'mixed' }, // denken
  { ...plain(5, 'noun'), plural: 'Leute', pluralOnly: true }, // die Leute
  { ...plain(6, 'noun'), gender: 'das', singularOnly: true }, // das Okay
  plain(7, 'pronoun'), // ich
  { ...plain(8, 'verb'), irregular: true, partizip2: 'gewesen', praeteritum: 'war', verbType: null }, // sein, irregular only
  { ...plain(9, 'noun'), gender: 'die', plural: 'Frauen' }, // die Frau
  plain(10, 'particle'),
]

function wordsIn(batches: number, perBatch = 10): IndexWord[] {
  return Array.from({ length: batches * perBatch }, (_, index) => ({
    batch: Math.floor(index / perBatch) + 1,
    id: index + 1,
    rank: index + 1,
  }))
}

function setup(words: IndexWord[] = wordsIn(2)) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  const content = new InMemoryContentIndex(words)
  const ports = {
    cards,
    content,
    facts: new InMemoryCardFacts(facts),
    scheduler: new FakeScheduler(),
    vocabulary,
  }
  return {
    cards,
    learning: new LearningEngine({ content, reviews: cards, vocabulary }),
    review: new ReviewEngine(ports),
    vocabulary,
  }
}

const typesOf = (cards: { cardType: string; wordId: number | string }[]) =>
  cards.map((card) => `${card.wordId}:${card.cardType}`)

describe('starting a review session', () => {
  test("introduces today's new words and gives each word the cards its kind needs", async () => {
    const { review } = setup()

    const session = await review.start(learner({ dailyNewWordLimit: 10 }), NOW)

    expect(typesOf(session.cards)).toEqual([
      '1:meaning',
      '1:gender-and-plural',
      '2:meaning',
      '2:principal-parts',
      '3:meaning',
      '4:meaning',
      '4:principal-parts',
      '5:meaning',
      '6:meaning',
      '6:gender-and-plural',
      '7:meaning',
      '8:meaning',
      '8:principal-parts',
      '9:meaning',
      '9:gender-and-plural',
      '10:meaning',
    ])
    expect(session.cards.every((card) => card.scheduling.state === 'new')).toBe(true)
  })
})

describe('words entering review', () => {
  test('a batch-path word enters the vocabulary; a word the learner added keeps its entry; known words get no cards', async () => {
    const { learning, review } = setup()
    await learning.addWord(LEARNER_ID, 5, { known: false }, new Date(NOW.getTime() - DAY))
    await learning.addWord(LEARNER_ID, 1, { known: true }, new Date(NOW.getTime() - DAY))

    const session = await review.start(learner({ dailyNewWordLimit: 3 }), NOW)

    expect(typesOf(session.cards)).toEqual(['5:meaning', '2:meaning', '2:principal-parts', '3:meaning'])
    const state = await learning.load(learner())
    expect(state.entryOf(5)).toMatchObject({ addedHow: 'added-from-page', stage: 'learning' })
    expect(state.entryOf(2)).toMatchObject({ addedAt: NOW, addedHow: 'batch-path', known: false })
    expect(state.entryOf(3)).toMatchObject({ addedHow: 'batch-path' })
    expect(state.entryOf(1)).toMatchObject({ known: true, stage: 'learnt' })
    expect(state.entryOf(4)).toBeNull()
  })

  test('on the exam path, list words enter the vocabulary added how: exam path, most frequent first', async () => {
    const { learning, review } = setup()

    const session = await review.start(learner({ dailyNewWordLimit: 3, examPath: [9, 7, 3] }), NOW)

    expect(typesOf(session.cards)).toEqual(['3:meaning', '7:meaning', '9:meaning', '9:gender-and-plural'])
    const state = await learning.load(learner())
    expect(state.entryOf(3)).toMatchObject({ addedAt: NOW, addedHow: 'exam-path', known: false })
    expect(state.entryOf(9)).toMatchObject({ addedHow: 'exam-path' })
    expect(state.entryOf(1)).toBeNull()
  })

  test('without the batch path only the words the learner added come in', async () => {
    const { learning, review } = setup()
    await learning.addWord(LEARNER_ID, 9, { known: false }, NOW)

    const session = await review.start(learner({ options: options({ batchPath: false }) }), NOW)

    expect(typesOf(session.cards)).toEqual(['9:meaning', '9:gender-and-plural'])
  })

  test('starting again the same day introduces nothing more and brings back the cards not yet answered', async () => {
    const { cards, review } = setup()
    const first = await review.start(learner({ dailyNewWordLimit: 2 }), NOW)

    const again = await review.start(learner({ dailyNewWordLimit: 2 }), new Date(NOW.getTime() + 60 * MINUTE))

    expect(typesOf(again.cards)).toEqual(typesOf(first.cards))
    expect(await cards.findDue(LEARNER_ID, new Date(NOW.getTime() + DAY))).toHaveLength(4)
  })

  test('the next day brings the next words', async () => {
    const { review } = setup()
    await review.start(learner({ dailyNewWordLimit: 1 }), NOW)

    const next = await review.start(learner({ dailyNewWordLimit: 1 }), new Date(NOW.getTime() + DAY))

    expect(typesOf(next.cards)).toEqual(['1:meaning', '1:gender-and-plural', '2:meaning', '2:principal-parts'])
  })
})

describe('the cards of a session', () => {
  test('due cards come first, by due time; cards of known and hidden words stay out', async () => {
    const words = wordsIn(2).map((word) =>
      word.id === 7 ? { ...word, usageLabels: ['vulgar'] } : word,
    )
    const { learning, review } = setup(words)
    const yesterday = new Date(NOW.getTime() - DAY)
    const first = await review.start(learner({ dailyNewWordLimit: 7 }), yesterday)
    // Answered yesterday: der Mann's meaning "good" (due in 2 days), denken's meaning "hard" (due in 1 day).
    const card = (wordId: number, type = 'meaning') =>
      first.cards.find((entry) => entry.wordId === wordId && entry.cardType === type)!
    await review.answer(learner(), { wordId: card(1).wordId, cardId: card(1).id, rating: 'good', reps: 0 }, yesterday)
    await review.answer(learner(), { wordId: card(4).wordId, cardId: card(4).id, rating: 'hard', reps: 0 }, yesterday)
    await review.answer(learner(), { wordId: card(2).wordId, cardId: card(2).id, rating: 'again', reps: 0 }, yesterday)
    await learning.addWord(LEARNER_ID, 3, { known: true }, yesterday)

    const session = await review.start(
      learner({ dailyNewWordLimit: 2, options: options({ batchPath: true, hideVulgarAndOffensiveWords: true }) }),
      NOW,
    )

    expect(typesOf(session.cards)).toEqual([
      '2:meaning',
      '4:meaning',
      '1:gender-and-plural',
      '2:principal-parts',
      '4:principal-parts',
      '5:meaning',
      '6:meaning',
      '6:gender-and-plural',
      '8:meaning',
      '8:principal-parts',
      '9:meaning',
      '9:gender-and-plural',
    ])
  })
})

describe('answering a card whose word no longer comes up', () => {
  test('a known word, or one the learner now hides, is not answered', async () => {
    const words: IndexWord[] = wordsIn(2).map((word) =>
      word.id === 2 ? { ...word, usageLabels: ['vulgar'] } : word,
    )
    const { cards, learning, review } = setup(words)
    const shown = (await review.start(learner({ dailyNewWordLimit: 2 }), NOW)).cards
    const first = shown.find((card) => card.wordId === 1)!
    const second = shown.find((card) => card.wordId === 2)!
    await learning.addWord(LEARNER_ID, 1, { known: true }, NOW)
    const hiding = learner({ options: options({ batchPath: true, hideVulgarAndOffensiveWords: true }) })

    expect(
      await review.answer(hiding, { cardId: first.id, rating: 'good', reps: 0, wordId: 1 }, NOW),
    ).toEqual({ status: 'not-found' })
    expect(
      await review.answer(hiding, { cardId: second.id, rating: 'good', reps: 0, wordId: 2 }, NOW),
    ).toEqual({ status: 'not-found' })
    expect(cards.logOf(LEARNER_ID)).toEqual([])
  })
})

describe('answering a card', () => {
  test('reschedules it with the scheduler and logs the answer with the state before and after', async () => {
    const { cards, review } = setup()
    const [card] = (await review.start(learner({ dailyNewWordLimit: 1 }), NOW)).cards
    const at = new Date(NOW.getTime() + 5 * MINUTE)

    const outcome = await review.answer(learner(), { wordId: card.wordId, cardId: card.id, rating: 'good', reps: 0 }, at)

    // The fake scheduler: "good" on a new card → review, 2 days' stability, due in 2 days.
    const after = {
      difficulty: 5,
      due: new Date(at.getTime() + 2 * DAY),
      elapsedDays: 0,
      lapses: 0,
      lastReview: at,
      learningStep: 0,
      reps: 1,
      scheduledDays: 2,
      stability: 2,
      state: 'review',
    }
    expect(outcome).toEqual({ scheduling: after, status: 'answered' })
    expect((await cards.findCard(LEARNER_ID, card.id))?.scheduling).toEqual(after)
    expect(cards.logOf(LEARNER_ID)).toEqual([
      { after, before: card.scheduling, cardId: card.id, rating: 'good', reviewedAt: at, wordId: 1 },
    ])
  })

  test('a second submit of the same answer is not logged again', async () => {
    const { cards, review } = setup()
    const [card] = (await review.start(learner({ dailyNewWordLimit: 1 }), NOW)).cards

    await review.answer(learner(), { wordId: card.wordId, cardId: card.id, rating: 'good', reps: 0 }, NOW)
    const second = await review.answer(learner(), { wordId: card.wordId, cardId: card.id, rating: 'easy', reps: 0 }, NOW)

    expect(second).toEqual({ status: 'already-answered' })
    expect(cards.logOf(LEARNER_ID)).toHaveLength(1)
    expect((await cards.findCard(LEARNER_ID, card.id))?.scheduling.stability).toBe(2)
  })

  test("a card that isn't the learner's is not found", async () => {
    const { review } = setup()
    const [card] = (await review.start(learner({ dailyNewWordLimit: 1 }), NOW)).cards

    expect(await review.answer(learner({ id: 8 }), { wordId: card.wordId, cardId: card.id, rating: 'good', reps: 0 }, NOW)).toEqual({
      status: 'not-found',
    })
  })
})

describe('learning stage', () => {
  /** Answers a card "good" each time it falls due, `times` times; the fake's stabilities: 2, 5, 12.5, 31.25 days. */
  async function goodOnTime(review: ReviewEngine, cards: InMemoryReviewCards, cardId: number | string, times: number) {
    for (let time = 0; time < times; time += 1) {
      const card = (await cards.findCard(LEARNER_ID, cardId))!
      const at = card.scheduling.reps === 0 ? NOW : card.scheduling.due
      await review.answer(learner(), { cardId, rating: 'good', reps: card.scheduling.reps, wordId: card.wordId }, at)
    }
  }

  test("a word is learnt once all its cards reach 21 days' stability, and learning again after a lapse", async () => {
    const { cards, learning, review } = setup()
    const session = await review.start(learner({ dailyNewWordLimit: 1 }), NOW)
    const [meaning, genderAndPlural] = session.cards

    await goodOnTime(review, cards, meaning.id, 4)
    expect((await cards.findCard(LEARNER_ID, meaning.id))?.scheduling.stability).toBeGreaterThanOrEqual(21)
    await goodOnTime(review, cards, genderAndPlural.id, 3)
    // One card at 31.25 days, the other at 12.5: the word is still being learnt.
    expect((await learning.load(learner())).entryOf(1)?.stage).toBe('learning')

    await goodOnTime(review, cards, genderAndPlural.id, 1)
    expect((await learning.load(learner())).entryOf(1)?.stage).toBe('learnt')
    expect((await learning.entryOf(LEARNER_ID, 1))?.stage).toBe('learnt')

    const lapsed = (await cards.findCard(LEARNER_ID, meaning.id))!
    await review.answer(learner(), { wordId: lapsed.wordId, cardId: lapsed.id, rating: 'again', reps: lapsed.scheduling.reps }, lapsed.scheduling.due)
    expect((await learning.load(learner())).entryOf(1)?.stage).toBe('learning')
  })
})

describe('before a session', () => {
  test('counts the cards due and the new words waiting today, without introducing any', async () => {
    const { learning, review } = setup()
    const yesterday = new Date(NOW.getTime() - DAY)
    const first = await review.start(learner({ dailyNewWordLimit: 2 }), yesterday)
    await review.answer(learner(), { wordId: first.cards[0].wordId, cardId: first.cards[0].id, rating: 'hard', reps: 0 }, yesterday)

    // Yesterday's four cards are due (one answered "hard", due now); two new words wait today.
    expect(await review.preview(learner({ dailyNewWordLimit: 2 }), NOW)).toEqual({ dueCards: 4, newWords: 2 })
    expect((await learning.load(learner())).entryOf(3)).toBeNull()
  })
})

describe('the known batches of a session', () => {
  test('are the batches before the current batch; every batch once all are in the vocabulary', async () => {
    const { review } = setup(wordsIn(2, 2))

    expect((await review.start(learner({ dailyNewWordLimit: 1 }), NOW)).knownUpToBatch).toBe(0)
    expect((await review.start(learner({ dailyNewWordLimit: 2 }), NOW)).knownUpToBatch).toBe(1)
    expect((await review.start(learner({ dailyNewWordLimit: 4 }), NOW)).knownUpToBatch).toBe(Infinity)
  })
})
