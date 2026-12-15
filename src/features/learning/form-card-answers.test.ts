import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryPresentForms,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { ReviewEngine } from './review-engine'
import { ReviewService } from './review-service'
import type { LearnerContext } from './types'

// Answering a form card (#93), at the review service's seam: the learner
// types both forms, the server grades them, then a wrong answer is recorded
// as again and a right one waits for its rating.

const NOW = new Date('2026-12-01T09:00:00.000Z')
const LEARNER_ID = 7
const WACHSEN = 1
const MACHEN = 2

type Learner = Extract<LearnerContext, { kind: 'learner' }>

const learner = (formCards = true): Learner => ({
  dailyNewWordLimit: 20,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, formCards },
})

async function setup() {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  await vocabulary.addMany(
    LEARNER_ID,
    [WACHSEN, MACHEN].map((wordId) => ({ addedAt: NOW, addedHow: 'added-from-page' as const, known: false, retired: false, wordId })),
  )
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex([WACHSEN, MACHEN].map((id) => ({ batch: 1, id, rank: id }))),
    facts: new InMemoryCardFacts([]),
    presentForms: new InMemoryPresentForms([{ accepted: [['wächst', 'wachst'], ['wächst', 'wachst']], wordId: WACHSEN }]),
    scheduler: new FakeScheduler(),
    vocabulary,
  })
  await engine.start(learner(), NOW)
  await engine.start(learner(), NOW)
  const [card] = await cards.findFormCards(LEARNER_ID)
  const [meaning] = (await cards.findDue(LEARNER_ID, NOW)).filter((due) => due.cardType === 'meaning')
  const service = new ReviewService(engine, { findWords: async () => [] }, () => NOW)
  return {
    /** The card as the screen shows it, with what was typed. */
    asShown: { cardId: card.id, reps: 0, wordId: WACHSEN },
    log: () => cards.logOf(LEARNER_ID).map(({ cardId, rating }) => [cardId, rating]),
    meaning,
    service,
    state: async () => (await cards.findCard(LEARNER_ID, card.id))!.scheduling,
  }
}

describe('checking a form card', () => {
  test('both right: nothing is recorded until the learner rates it hard, good or easy', async () => {
    const { asShown, log, service, state } = await setup()

    const checked = await service.check(learner(), { ...asShown, typed: ['wächst', 'wächst'] })

    expect(checked).toEqual({
      forms: [
        { accepted: ['wächst', 'wachst'], right: true },
        { accepted: ['wächst', 'wachst'], right: true },
      ],
      status: 'right',
    })
    expect(log()).toEqual([])

    expect(await service.answer(learner(), { ...asShown, rating: 'good', typed: ['wächst', 'wächst'] })).toEqual({ status: 'answered' })
    expect(log()).toEqual([[asShown.cardId, 'good']])
    expect(await state()).toMatchObject({ reps: 1, state: 'review' })
  })

  test('any listed form is accepted, spaces around it ignored', async () => {
    const { asShown, service } = await setup()

    expect(await service.check(learner(), { ...asShown, typed: [' wachst ', 'wächst'] })).toMatchObject({ status: 'right' })
  })

  test('one wrong: the right forms, the wrong one marked, and again recorded once', async () => {
    const { asShown, log, service, state } = await setup()

    const checked = await service.check(learner(), { ...asShown, typed: ['wächst', 'wächt'] })

    expect(checked).toEqual({
      forms: [
        { accepted: ['wächst', 'wachst'], right: true },
        { accepted: ['wächst', 'wachst'], right: false },
      ],
      status: 'wrong',
    })
    expect(log()).toEqual([[asShown.cardId, 'again']])
    expect(await state()).toMatchObject({ reps: 1, state: 'learning' })
  })

  test('exactly as written: a missing umlaut, a capital or an empty field is wrong', async () => {
    for (const typed of [['wächst', 'waechst'], ['Wächst', 'wächst'], ['', ''], ['wächst', '   ']]) {
      const { asShown, log, service } = await setup()
      expect(await service.check(learner(), { ...asShown, typed })).toMatchObject({ status: 'wrong' })
      expect(log()).toHaveLength(1)
    }
  })

  test('a second submit of the same card is recorded once and gives no forms away', async () => {
    const { asShown, log, service } = await setup()
    await service.check(learner(), { ...asShown, typed: ['', ''] })

    expect(await service.check(learner(), { ...asShown, typed: ['', ''] })).toEqual({ status: 'already-answered' })
    expect(log()).toEqual([[asShown.cardId, 'again']])
  })
})

describe('rating a form card', () => {
  test('a wrong answer takes no rating but again, whatever the browser says', async () => {
    const { asShown, log, service } = await setup()

    for (const rating of ['hard', 'good', 'easy']) {
      expect(await service.answer(learner(), { ...asShown, rating, typed: ['wächst', 'wächt'] })).toEqual({ status: 'refused' })
      // Without the typed forms there is nothing to grade.
      expect(await service.answer(learner(), { ...asShown, rating })).toEqual({ status: 'refused' })
    }
    expect(log()).toEqual([])
  })

  test("a reload after a wrong answer can't turn it into a right one", async () => {
    const { asShown, log, service } = await setup()
    await service.check(learner(), { ...asShown, typed: ['falsch', ''] })

    expect(await service.answer(learner(), { ...asShown, rating: 'easy', typed: ['wächst', 'wächst'] })).toEqual({
      status: 'already-answered',
    })
    expect(log()).toEqual([[asShown.cardId, 'again']])
  })

  test('a right answer is hard, good or easy, not again', async () => {
    const { asShown, log, service } = await setup()

    expect(await service.answer(learner(), { ...asShown, rating: 'again', typed: ['wächst', 'wächst'] })).toEqual({ status: 'refused' })
    expect(log()).toEqual([])
  })
})

describe('what cannot be checked', () => {
  test('a card with the option off, of another type or of another word is not found; nothing is recorded', async () => {
    const { asShown, log, meaning, service } = await setup()
    const typed = ['wächst', 'wächst']

    expect(await service.check(learner(false), { ...asShown, typed })).toEqual({ status: 'not-found' })
    expect(await service.answer(learner(false), { ...asShown, rating: 'good', typed })).toEqual({ status: 'not-found' })
    expect(await service.check(learner(), { cardId: meaning.id, reps: 0, typed, wordId: meaning.wordId })).toEqual({ status: 'not-found' })
    expect(await service.check(learner(), { ...asShown, typed, wordId: MACHEN })).toEqual({ status: 'not-found' })
    expect(log()).toEqual([])
  })

  test('input that is not two typed forms is an error', async () => {
    const { asShown, log, service } = await setup()

    for (const typed of [undefined, 'wächst', ['wächst'], ['a', 'b', 'c'], [1, 2], ['a'.repeat(201), 'b']]) {
      expect(await service.check(learner(), { ...asShown, typed })).toEqual({ status: 'error' })
    }
    expect(log()).toEqual([])
  })

  test('the other card types are answered as before, with no typed forms', async () => {
    const { log, meaning, service } = await setup()

    expect(await service.answer(learner(), { cardId: meaning.id, rating: 'again', reps: 0, wordId: meaning.wordId })).toEqual({
      status: 'answered',
    })
    expect(log()).toEqual([[meaning.id, 'again']])
  })
})
