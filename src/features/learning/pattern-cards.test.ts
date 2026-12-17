import { describe, expect, test } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import { LearningEngine } from './engine'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryPatternNouns,
  InMemoryPresentForms,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { patternKeys, type PatternNoun } from './patterns'
import { ReviewEngine } from './review-engine'
import { patternNoun } from './test-support/pattern-nouns'
import type { ReviewRating } from './scheduler'
import type { IndexWord, LearnerContext, VocabularyEntry, WordId } from './types'

// Pattern cards (#94) in the review engine: which patterns get a card, in
// which order and how many a day, and which noun each session asks with.

const NOW = new Date('2026-12-10T09:00:00.000Z')
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
const LEARNER_ID = 7

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** A regular masculine noun, singular only: it fits the six masculine patterns. */
const masculine = (id: number): PatternNoun =>
  patternNoun(id, 'der', [`der N${id}`, `den N${id}`, `dem N${id}`, `des N${id}s`], null)
const feminine = (id: number): PatternNoun => patternNoun(id, 'die', [`die F${id}`, `die F${id}`, `der F${id}`, `der F${id}`], null)

const learner = (review: Partial<ReviewCardOptions> = {}, options = {}): Learner => ({
  dailyNewWordLimit: 20,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false, ...options },
  review: { ...defaultReviewCardOptions, formCards: true, ...review },
})

interface Setup {
  entries?: Record<number, Partial<VocabularyEntry>>
  nouns: PatternNoun[]
  /** Verbs with a present change, in review since two days ago. */
  verbs?: number[]
  words?: Record<number, Partial<IndexWord>>
}

async function setup({ entries = {}, nouns, verbs = [], words = {} }: Setup) {
  const vocabulary = new InMemoryVocabularyRepository()
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  const ids = [...nouns.map((noun) => Number(noun.wordId)), ...verbs]
  await vocabulary.addMany(
    LEARNER_ID,
    ids.map((wordId) => ({
      addedAt: new Date(NOW.getTime() - 5 * DAY),
      addedHow: 'added-from-page' as const,
      // Known words: they bring no cards of their own.
      known: !verbs.includes(wordId),
      retired: false,
      wordId,
      ...entries[wordId],
    })),
  )
  const introduced = new Date(NOW.getTime() - 2 * DAY)
  await cards.addMany(
    LEARNER_ID,
    verbs.map((wordId) => ({ cardType: 'meaning' as const, createdAt: introduced, scheduling: scheduler.initialState(introduced), wordId })),
  )
  const content = new InMemoryContentIndex(ids.map((id) => ({ batch: 1, id, rank: id, ...words[id] })))
  const engine = new ReviewEngine({
    cards,
    content,
    facts: new InMemoryCardFacts([]),
    patternNouns: new InMemoryPatternNouns(nouns),
    presentForms: new InMemoryPresentForms(verbs.map((wordId) => ({ accepted: [['a'], ['b']], wordId }))),
    scheduler,
    vocabulary,
  })
  const learning = new LearningEngine({ content, reviews: cards, vocabulary })
  const patterns = async () =>
    (await cards.findFormCards(LEARNER_ID)).filter((card) => card.cardType === 'pattern').map((card) => card.pattern)
  return { cards, engine, learning, patterns, vocabulary }
}

/** The question a session's pattern cards ask, by pattern: the noun as shown. */
async function asked(engine: ReviewEngine, now = NOW, who = learner()) {
  const { cards, patterns } = await engine.start(who, now)
  return cards.flatMap((card) => {
    const question = card.cardType === 'pattern' ? patterns?.get(card.id) : undefined
    return question ? [{ card, noun: question.question.noun, pattern: card.pattern!, wordId: question.wordId }] : []
  })
}

describe('new pattern cards', () => {
  test('one per pattern three nouns of the vocabulary fit, known words included, in the order of introduction', async () => {
    const { engine, patterns } = await setup({ nouns: [masculine(1), masculine(2), masculine(3), feminine(4), feminine(5)] })

    expect(await asked(engine)).toHaveLength(5)

    expect(await patterns()).toEqual([
      'article:accusative:definite:masculine',
      'article:accusative:indefinite:masculine',
      'article:dative:definite:masculine',
      'article:dative:indefinite:masculine',
      'article:genitive:definite:masculine',
    ])
  })

  test('never two for one pattern: later days bring the rest, then nothing', async () => {
    const { engine, patterns } = await setup({ nouns: [1, 2, 3].map(masculine) })

    for (const day of [0, 0, 1, 2]) await engine.start(learner(), new Date(NOW.getTime() + day * DAY))

    expect(await patterns()).toEqual(patternKeys.filter((key) => key.endsWith(':masculine')))
  })

  test('two nouns are too few; retired and hidden words don’t count', async () => {
    const nouns = [1, 2, 3].map(masculine)
    const retired = await setup({ entries: { 3: { retired: true } }, nouns })
    expect(await asked(retired.engine)).toEqual([])

    const vulgar = { 3: { usageLabels: ['vulgar'] } } as unknown as Setup['words']
    const hidden = await setup({ nouns, words: vulgar })
    expect(await asked(hidden.engine, NOW, learner({}, { hideVulgarAndOffensiveWords: true }))).toEqual([])
    expect(await asked(hidden.engine, NOW, learner({}, { hideVulgarAndOffensiveWords: false }))).toHaveLength(5)
  })

  test('off: none are made or come up, and those there are keep their schedules', async () => {
    const { cards, engine, patterns } = await setup({ nouns: [1, 2, 3].map(masculine) })
    const off = learner({ formCards: false })

    expect((await engine.start(off, NOW)).cards).toEqual([])
    expect(await patterns()).toEqual([])

    await engine.start(learner(), NOW)
    const before = await cards.findFormCards(LEARNER_ID)
    expect((await engine.start(off, NOW)).cards).toEqual([])
    expect(await engine.preview(off, NOW)).toEqual({ dueCards: 0, newWords: 0 })
    expect(await cards.findFormCards(LEARNER_ID)).toEqual(before)
  })

  test('they share the form cards’ daily limit, in turns with the verbs’ cards', async () => {
    const { cards, engine } = await setup({ nouns: [1, 2, 3].map(masculine), verbs: [11, 12, 13, 14, 15] })
    const kinds = async () => (await cards.findFormCards(LEARNER_ID)).map((card) => card.cardType)

    expect(await engine.preview(learner({ dailyNewFormCardLimit: 4 }), NOW)).toMatchObject({ newFormCards: 4 })
    await engine.start(learner({ dailyNewFormCardLimit: 4 }), NOW)
    expect((await kinds()).sort()).toEqual(['pattern', 'pattern', 'present-forms', 'present-forms'])

    // No more that day; the next day again.
    await engine.start(learner({ dailyNewFormCardLimit: 4 }), new Date(NOW.getTime() + MINUTE))
    expect(await kinds()).toHaveLength(4)
    await engine.start(learner({ dailyNewFormCardLimit: 4 }), new Date(NOW.getTime() + DAY))
    expect(await kinds()).toHaveLength(8)
  })

  test('each takes a slot of the daily new words, at most half together', async () => {
    const { engine } = await setup({ nouns: [1, 2, 3].map(masculine) })

    expect(await engine.preview({ ...learner(), dailyNewWordLimit: 4 }, NOW)).toEqual({ dueCards: 0, newFormCards: 2, newWords: 0 })
  })

  test('they leave every word’s learning stage alone', async () => {
    const { engine, learning } = await setup({ entries: { 1: { known: false } }, nouns: [1, 2, 3].map(masculine) })
    await engine.start(learner(), NOW)
    const before = await learning.load(learner())

    const [first] = await asked(engine, new Date(NOW.getTime() + MINUTE))
    expect(first.pattern).toBe('article:accusative:definite:masculine')
    await engine.check(learner(), { cardId: first.card.id, reps: 0, typed: ['falsch'], wordId: first.wordId }, NOW)

    const after = await learning.load(learner())
    expect(after.vocabularyByStage()).toEqual(before.vocabularyByStage())
    expect([1, 2, 3].map((id) => after.entryOf(id))).toEqual([1, 2, 3].map((id) => before.entryOf(id)))
    expect([1, 2, 3].map((id) => after.hasReviewCards(id))).toEqual([true, false, false])
  })
})

describe('the noun a pattern card asks with', () => {
  const PATTERN = 'article:accusative:definite:masculine'
  const nouns = [1, 2, 3].map(masculine)
  const ask = async (engine: ReviewEngine, now: Date) => (await asked(engine, now)).find(({ pattern }) => pattern === PATTERN)!
  const answers = (id: WordId) => [`den N${id}`]
  const answerRight = async (engine: ReviewEngine, shown: Awaited<ReturnType<typeof ask>>, now: Date, rating: ReviewRating = 'good') =>
    engine.answer(
      learner(),
      { cardId: shown.card.id, rating, reps: shown.card.scheduling.reps, typed: answers(shown.wordId), wordId: shown.wordId },
      now,
    )

  test('stays until it is answered: a reload or a second tab asks the same', async () => {
    const { engine } = await setup({ nouns })
    const first = await ask(engine, NOW)

    expect(first.noun).toBe(`der N${first.wordId}`)
    for (const minute of [1, 2, 3]) expect((await ask(engine, new Date(NOW.getTime() + minute * MINUTE))).wordId).toBe(first.wordId)
  })

  test('changes after every right answer, hard too', async () => {
    const { engine } = await setup({ nouns })
    let now = NOW
    let shown = await ask(engine, now)
    for (const rating of ['good', 'hard', 'easy', 'good'] as const) {
      expect(await answerRight(engine, shown, now, rating)).toMatchObject({ status: 'answered' })
      now = new Date(now.getTime() + 400 * DAY)
      const next = await ask(engine, now)
      expect(next.wordId).not.toBe(shown.wordId)
      expect((await ask(engine, now)).wordId).toBe(next.wordId)
      shown = next
    }
  })

  test('stays the same after a wrong answer', async () => {
    const { engine } = await setup({ nouns })
    const shown = await ask(engine, NOW)
    expect(await engine.check(learner(), { cardId: shown.card.id, reps: 0, typed: ['dem N1'], wordId: shown.wordId }, NOW)).toMatchObject({ status: 'wrong' })

    const later = new Date(NOW.getTime() + DAY)
    expect((await ask(engine, later)).wordId).toBe(shown.wordId)
  })

  test('is the same again after a right answer when no other fits', async () => {
    const { engine, vocabulary } = await setup({ nouns })
    const shown = await ask(engine, NOW)
    await answerRight(engine, shown, NOW)
    for (const { wordId } of nouns) if (wordId !== shown.wordId) vocabulary.removeWhere(LEARNER_ID, wordId, () => true)

    expect((await ask(engine, new Date(NOW.getTime() + 400 * DAY))).wordId).toBe(shown.wordId)
  })

  test('is another once it has left the vocabulary; with none left the card waits, kept', async () => {
    const { cards, engine, patterns, vocabulary } = await setup({ nouns })
    const shown = await ask(engine, NOW)
    vocabulary.removeWhere(LEARNER_ID, shown.wordId, () => true)

    const other = await ask(engine, NOW)
    expect(other.wordId).not.toBe(shown.wordId)
    // The question of the first tab is no longer the card's.
    expect(await answerRight(engine, shown, NOW)).toEqual({ status: 'not-found' })

    for (const { wordId } of nouns) vocabulary.removeWhere(LEARNER_ID, wordId, () => true)
    expect(await asked(engine)).toEqual([])
    expect(await engine.preview(learner(), NOW)).toMatchObject({ dueCards: 0 })
    expect(await patterns()).toHaveLength(5)
    expect(cards.logOf(LEARNER_ID)).toEqual([])
  })

  test('the first of two sessions started at once decides it', async () => {
    const { engine } = await setup({ nouns })
    await answerRight(engine, await ask(engine, NOW), NOW)
    const later = new Date(NOW.getTime() + 400 * DAY)

    const [one, two] = await Promise.all([ask(engine, later), ask(engine, later)])

    expect(one.wordId).toBe(two.wordId)
  })

  test('the preview stores nothing', async () => {
    const { cards, engine } = await setup({ nouns })
    await answerRight(engine, await ask(engine, NOW), NOW)
    const before = await cards.findFormCards(LEARNER_ID)

    expect(await engine.preview(learner(), new Date(NOW.getTime() + 400 * DAY))).toMatchObject({ dueCards: 5 })

    expect(await cards.findFormCards(LEARNER_ID)).toEqual(before)
  })
})

describe('answering a pattern card', () => {
  async function shown() {
    const all = await setup({ nouns: [1, 2, 3].map(masculine) })
    const [first] = await asked(all.engine)
    const { wordId } = first
    return { ...all, other: [1, 2, 3].find((id) => id !== wordId)!, shown: { cardId: first.card.id, reps: 0, wordId }, wordId }
  }

  test('right: nothing is recorded until it is rated hard, good or easy; the log names the pattern and the noun', async () => {
    const { cards, engine, shown: card, wordId } = await shown()
    const typed = [` den N${wordId} `]

    expect(await engine.check(learner(), { ...card, typed }, NOW)).toEqual({
      forms: [{ accepted: [`den N${wordId}`], right: true }],
      status: 'right',
    })
    expect(cards.logOf(LEARNER_ID)).toEqual([])
    expect(await engine.answer(learner(), { ...card, rating: 'again', typed }, NOW)).toEqual({ status: 'refused' })
    expect(await engine.answer(learner(), { ...card, rating: 'good', typed }, NOW)).toMatchObject({ status: 'answered' })
    expect(await engine.answer(learner(), { ...card, rating: 'good', typed }, NOW)).toEqual({ status: 'already-answered' })
    expect(cards.logOf(LEARNER_ID)).toMatchObject([{ cardId: card.cardId, pattern: 'article:accusative:definite:masculine', rating: 'good', wordId }])
  })

  test('wrong: again, recorded once, then the right form', async () => {
    const { cards, engine, shown: card, wordId } = await shown()

    for (const typed of [['den'], [''], [`Den N${wordId}`]]) {
      const outcome = await engine.check(learner(), { ...card, typed }, NOW)
      if (cards.logOf(LEARNER_ID).length === 1 && typed[0] !== 'den') expect(outcome).toEqual({ status: 'already-answered' })
      else expect(outcome).toEqual({ forms: [{ accepted: [`den N${wordId}`], right: false }], status: 'wrong' })
    }
    expect(cards.logOf(LEARNER_ID).map(({ rating }) => rating)).toEqual(['again'])
  })

  test('another noun than the one asked, or a word of the card’s noun since retired, is not graded', async () => {
    const { cards, engine, other, shown: card, vocabulary, wordId } = await shown()

    expect(await engine.check(learner(), { ...card, typed: [`den N${other}`], wordId: other }, NOW)).toEqual({ status: 'not-found' })
    expect(await engine.answer(learner(), { ...card, rating: 'good', typed: [`den N${other}`], wordId: other }, NOW)).toEqual({ status: 'not-found' })
    expect(await engine.check(learner({ formCards: false }), { ...card, typed: [`den N${wordId}`] }, NOW)).toEqual({ status: 'not-found' })
    // Two answers for one question.
    expect(await engine.check(learner(), { ...card, typed: ['den', `N${wordId}`] }, NOW)).toEqual({ status: 'refused' })
    vocabulary.removeWhere(LEARNER_ID, wordId, () => true)
    expect(await engine.check(learner(), { ...card, typed: [`den N${wordId}`] }, NOW)).toEqual({ status: 'not-found' })
    expect(cards.logOf(LEARNER_ID)).toEqual([])
  })
})
