import { describe, expect, test, vi } from 'vitest'

import { examPhrasePurposes, type ExamPhrasePurpose } from '@/features/exam/phrases'
import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultExamCardOptions, defaultReviewCardOptions, type ExamCardOptions } from '@/features/learning-options/review-card-options'
import { FakeScheduler } from './fake-scheduler'
import { InMemoryCardFacts, InMemoryContentIndex, InMemoryExamPhrases, InMemoryReviewCards, InMemoryVocabularyRepository } from './in-memory'
import { ReviewEngine } from './review-engine'
import type { LearnerContext } from './types'

// Phrase cards (#147): exam phrases learnt in the review, for accounts with the exam area. Thirty words added from their
// pages wait to come into review; six phrases of three purposes wait to become cards.

const NOW = new Date('2026-12-10T09:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

const phrases: { id: number; purpose: ExamPhrasePurpose }[] = [
  { id: 101, purpose: 'complain' },
  { id: 102, purpose: 'complain' },
  { id: 103, purpose: 'complain' },
  { id: 104, purpose: 'suggest' },
  { id: 105, purpose: 'suggest' },
  { id: 106, purpose: 'agree' },
]

const learner = (dailyNewWordLimit: number, exam: Partial<ExamCardOptions> | null = {}): Learner => ({
  dailyNewWordLimit,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, ...(exam ? { exam: { ...defaultExamCardOptions, ...exam } } : {}) },
})

async function setup(active = phrases) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  const examPhrases = new InMemoryExamPhrases(active)
  await vocabulary.addMany(
    LEARNER_ID,
    range(1, 30).map((wordId) => ({ addedAt: new Date(NOW.getTime() - DAY + wordId), addedHow: 'added-from-page' as const, known: false, retired: false, wordId })),
  )
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex(range(1, 30).map((id) => ({ batch: 1, id, rank: id }))),
    examPhrases,
    facts: new InMemoryCardFacts([]),
    scheduler,
    vocabulary,
  })
  const phraseCards = async () => (await cards.findDue(LEARNER_ID, new Date(NOW.getTime() + 365 * DAY))).filter((card) => card.cardType === 'phrase')
  const made = async () => ({ phrases: (await phraseCards()).map((card) => card.wordId), words: (await cards.findByLearner(LEARNER_ID)).length })
  return { cards, engine, examPhrases, made, phraseCards, scheduler }
}

describe('phrase cards (#147)', () => {
  test('5 new ones a day, the purposes in turn, each taking a slot of the daily new-word limit', async () => {
    const { engine, made } = await setup()
    const session = await engine.start(learner(20), NOW)

    expect(await made()).toEqual({ phrases: [101, 104, 106, 102, 105], words: 15 })
    expect(session.cards.filter((card) => card.cardType === 'phrase')).toHaveLength(5)

    // Later the same day: no more.
    await engine.start(learner(20), new Date(NOW.getTime() + 60_000))
    expect(await made()).toEqual({ phrases: [101, 104, 106, 102, 105], words: 15 })
    // The next day the last one, and new words fill the rest of the limit.
    await engine.start(learner(20), new Date(NOW.getTime() + DAY))
    expect((await made()).phrases).toHaveLength(6)
  })

  test('the purposes take turns across days: each gets a card before any gets a second', async () => {
    const all = examPhrasePurposes.flatMap((purpose, index) => [
      { id: 200 + index, purpose },
      { id: 300 + index, purpose },
    ])
    const { engine, phraseCards } = await setup(all)
    const purposeOf = new Map(all.map((phrase) => [phrase.id, phrase.purpose]))
    const purposes = async () => (await phraseCards()).map((card) => purposeOf.get(Number(card.wordId)))

    await engine.start(learner(20), NOW)
    await engine.start(learner(20), new Date(NOW.getTime() + DAY))
    const twoDays = await purposes()
    expect(twoDays).toHaveLength(10)
    expect(new Set(twoDays).size).toBe(10)

    await engine.start(learner(20), new Date(NOW.getTime() + 2 * DAY))
    const threeDays = await purposes()
    expect(threeDays).toHaveLength(15)
    expect(new Set(threeDays)).toEqual(new Set(examPhrasePurposes))
  })

  test("the learner's own daily limit, and never more than half of the daily new words", async () => {
    const own = await setup()
    await own.engine.start(learner(20, { dailyNewPhraseCardLimit: 2 }), NOW)
    expect(await own.made()).toEqual({ phrases: [101, 104], words: 18 })

    const few = await setup()
    await few.engine.start(learner(4), NOW)
    expect(await few.made()).toEqual({ phrases: [101, 104], words: 2 })
  })

  test('a preview counts them without making any', async () => {
    const { engine, made } = await setup()
    expect(await engine.preview(learner(20), NOW)).toMatchObject({ newPhraseCards: 5, newWords: 15 })
    expect(await made()).toEqual({ phrases: [], words: 0 })
    expect(await engine.preview(learner(20, null), NOW)).not.toHaveProperty('newPhraseCards')
  })

  test('a purpose switched off brings none, and its cards no longer come up', async () => {
    const { engine, made } = await setup()
    await engine.start(learner(20), NOW)

    const session = await engine.start(learner(20, { purposesOff: ['complain'] }), new Date(NOW.getTime() + DAY))
    expect((await made()).phrases).toEqual([101, 104, 106, 102, 105])
    expect(session.cards.filter((card) => card.cardType === 'phrase').map((card) => card.wordId).sort()).toEqual([104, 105, 106])
  })

  test('without the exam area there are none, and those made before no longer come up', async () => {
    const { engine, made } = await setup()
    await engine.start(learner(20, null), NOW)
    expect(await made()).toEqual({ phrases: [], words: 20 })

    const other = await setup()
    await other.engine.start(learner(20), NOW)
    const session = await other.engine.start(learner(20, null), new Date(NOW.getTime() + DAY))
    expect(session.cards.filter((card) => card.cardType === 'phrase')).toEqual([])
  })

  test("a retired phrase's card no longer comes up, and is not answered", async () => {
    const { engine, examPhrases, phraseCards } = await setup()
    await engine.start(learner(20), NOW)
    const [card] = await phraseCards()
    examPhrases.retire(card.wordId)

    const session = await engine.start(learner(20), new Date(NOW.getTime() + DAY))
    expect(session.cards.map((due) => due.id)).not.toContain(card.id)
    expect(await engine.answer(learner(20), { cardId: card.id, rating: 'good', reps: 0, wordId: card.wordId }, NOW)).toEqual({ status: 'not-found' })
  })

  test('the phrases are read once a start, not for an answer, and not at all without the exam area', async () => {
    const { engine, examPhrases, phraseCards } = await setup()
    await engine.start(learner(20), NOW)
    const reads = vi.spyOn(examPhrases, 'findPhrases')

    // The next day: due phrase cards and a new one.
    const session = await engine.start(learner(20), new Date(NOW.getTime() + DAY))
    expect(session.cards.filter((card) => card.cardType === 'phrase')).toHaveLength(6)
    expect(reads).toHaveBeenCalledTimes(1)

    reads.mockClear()
    const [card] = await phraseCards()
    expect(await engine.answer(learner(20), { cardId: card.id, rating: 'good', reps: 0, wordId: card.wordId }, NOW)).toMatchObject({ status: 'answered' })
    expect(reads).not.toHaveBeenCalled()

    await engine.start(learner(20, null), new Date(NOW.getTime() + 2 * DAY))
    expect(reads).not.toHaveBeenCalled()
  })

  test('the same scheduler and review log as every other card', async () => {
    const { cards, engine, phraseCards } = await setup()
    await engine.start(learner(20), NOW)
    const [card] = await phraseCards()

    expect(await engine.answer(learner(20), { cardId: card.id, rating: 'good', reps: 0, wordId: card.wordId }, NOW)).toMatchObject({ status: 'answered' })
    expect(await engine.answer(learner(20), { cardId: card.id, rating: 'good', reps: 0, wordId: card.wordId }, NOW)).toEqual({ status: 'already-answered' })
    expect(cards.logOf(LEARNER_ID)).toEqual([expect.objectContaining({ cardId: card.id, rating: 'good', wordId: card.wordId })])
    // Not a word: no word's learning stage counts it.
    expect((await cards.findByLearner(LEARNER_ID)).map((state) => state.wordId)).not.toContain(card.wordId)
  })
})
