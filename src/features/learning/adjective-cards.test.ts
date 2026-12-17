import { describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { defaultReviewCardOptions, type ReviewCardOptions } from '@/features/learning-options/review-card-options'
import { adjectivePatternKeys, type PatternAdjective } from './adjective-patterns'
import { FakeScheduler } from './fake-scheduler'
import {
  InMemoryCardFacts,
  InMemoryContentIndex,
  InMemoryPatternAdjectives,
  InMemoryPatternNouns,
  InMemoryReviewCards,
  InMemoryVocabularyRepository,
} from './in-memory'
import { patternKeys, type PatternNoun } from './patterns'
import { ReviewEngine } from './review-engine'
import type { ReviewCard } from './review-types'
import type { ReviewRating } from './scheduler'
import { declined, patternAdjective } from './test-support/pattern-adjectives'
import { patternNoun } from './test-support/pattern-nouns'
import type { LearnerContext, WordId } from './types'

// Pattern cards about adjective endings (#95) in the review engine: when a
// pattern gets its card, and which adjective and noun each session asks with.

const NOW = new Date('2026-12-17T09:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const LEARNER_ID = 7
const later = (days: number) => new Date(NOW.getTime() + days * DAY)

type Learner = Extract<LearnerContext, { kind: 'learner' }>

/** A regular masculine noun, singular only. */
const masculine = (id: number): PatternNoun =>
  patternNoun(id, 'der', [`der N${id}`, `den N${id}`, `dem N${id}`, `des N${id}s`], null)
const NOUNS = [1, 2, 3].map(masculine)

const gut = declined(101, 'gut')
const neu = declined(102, 'neu')
/** Goes with noun 2 only. */
const jung = declined(103, 'jung', 'jung', [2])

const learner = (review: Partial<ReviewCardOptions> = {}): Learner => ({
  dailyNewWordLimit: 100,
  id: LEARNER_ID,
  kind: 'learner',
  options: { ...defaultLearningSetup.options, batchPath: false },
  review: { ...defaultReviewCardOptions, dailyNewFormCardLimit: 50, formCards: true, ...review },
})

/** What became of an article pattern's card: not answered, or each rating in turn. */
type Answered = Record<string, readonly ReviewRating[]>

const allAnswered: Answered = Object.fromEntries(patternKeys.map((key) => [key, ['good']]))

async function setup({
  adjectives = [gut],
  answered = allAnswered,
  nouns = NOUNS,
  random,
  vocabulary: words = [1, 2, 3, 103],
}: {
  adjectives?: PatternAdjective[]
  answered?: Answered
  nouns?: PatternNoun[]
  random?: () => number
  vocabulary?: number[]
} = {}) {
  const vocabulary = new InMemoryVocabularyRepository()
  await vocabulary.addMany(
    LEARNER_ID,
    words.map((wordId) => ({ addedAt: later(-5), addedHow: 'added-from-page' as const, known: true, retired: false, wordId })),
  )
  const cards = new InMemoryReviewCards()
  const scheduler = new FakeScheduler()
  // A card for each of the 24 article patterns, made days ago.
  await cards.addMany(
    LEARNER_ID,
    patternKeys.map((pattern) => ({ cardType: 'pattern' as const, createdAt: later(-4), pattern, scheduling: scheduler.initialState(later(-4)), wordId: nouns[0].wordId })),
  )
  for (const card of await cards.findFormCards(LEARNER_ID)) {
    let before = card.scheduling
    for (const rating of answered[card.pattern!] ?? []) {
      const after = scheduler.next(before, rating, later(-3))
      await cards.recordAnswer(LEARNER_ID, { after, before, cardId: card.id, pattern: card.pattern!, rating, reviewedAt: later(-3), wordId: card.wordId })
      before = after
    }
  }
  const patternAdjectives = new InMemoryPatternAdjectives(adjectives)
  const read = vi.spyOn(patternAdjectives, 'findAdjectives')
  const engine = new ReviewEngine({
    cards,
    content: new InMemoryContentIndex([...new Set([1, 2, 3, 101, 102, 103, ...words])].map((id) => ({ batch: 1, id, rank: id }))),
    facts: new InMemoryCardFacts([]),
    patternAdjectives,
    patternNouns: new InMemoryPatternNouns(nouns),
    random,
    scheduler,
    vocabulary,
  })
  const adjectivePatterns = async () =>
    (await cards.findFormCards(LEARNER_ID)).map((card) => card.pattern!).filter((pattern) => pattern.startsWith('adjective:'))
  return { adjectivePatterns, cards, engine, read, vocabulary }
}

interface Asked {
  adjectiveId: WordId
  card: ReviewCard
  pattern: string
  wordId: WordId
}

/** The adjective pattern cards of a session, each with the words it asks with. */
async function asked(engine: ReviewEngine, now = NOW, who = learner()): Promise<Asked[]> {
  const { cards, patterns } = await engine.start(who, now)
  return cards.flatMap((card) => {
    const question = patterns?.get(card.id)
    return question?.adjectiveId == null ? [] : [{ adjectiveId: question.adjectiveId, card, pattern: card.pattern!, wordId: question.wordId }]
  })
}

const MASCULINE = adjectivePatternKeys.filter((key) => key.endsWith(':masculine'))
const [WEAK, , WEAK_DATIVE] = MASCULINE
const weakDative = async (engine: ReviewEngine, now = NOW) => (await asked(engine, now)).find(({ pattern }) => pattern === WEAK_DATIVE)!

describe('when an adjective pattern gets its card', () => {
  test('after the article patterns: weak, mixed, strong; within each by case; within the daily limit', async () => {
    const { adjectivePatterns, engine } = await setup()
    const five = learner({ dailyNewFormCardLimit: 5 })

    expect(await engine.preview(five, NOW)).toMatchObject({ newFormCards: 5 })
    await engine.start(five, NOW)
    expect(await adjectivePatterns()).toEqual(MASCULINE.slice(0, 5))
    await engine.start(five, NOW)
    expect(await adjectivePatterns()).toEqual(MASCULINE.slice(0, 5))
    for (const day of [1, 2, 3]) await engine.start(five, later(day))
    expect(await adjectivePatterns()).toEqual(MASCULINE)
    expect(MASCULINE).toHaveLength(12)
  })

  test('the nominative waits for nothing; another case waits until its article pattern was answered right once', async () => {
    const { adjectivePatterns, engine } = await setup({ answered: {} })
    await engine.start(learner(), NOW)
    expect(await adjectivePatterns()).toEqual(['adjective:weak:nominative:masculine', 'adjective:mixed:nominative:masculine', 'adjective:strong:nominative:masculine'])
  })

  test('after der it waits for the definite article, after ein for the indefinite one, without an article for the definite one', async () => {
    const withoutNominative = async (answered: Answered) => {
      const { adjectivePatterns, engine } = await setup({ answered })
      await engine.start(learner(), NOW)
      return (await adjectivePatterns()).filter((key) => !key.includes(':nominative:'))
    }

    expect(await withoutNominative({ 'article:dative:definite:masculine': ['hard'] })).toEqual(['adjective:weak:dative:masculine', 'adjective:strong:dative:masculine'])
    expect(await withoutNominative({ 'article:dative:indefinite:masculine': ['easy'] })).toEqual(['adjective:mixed:dative:masculine'])
    // Another case or gender, or only wrong answers, don't count; a right one counts for good.
    expect(await withoutNominative({ 'article:dative:definite:feminine': ['good'], 'article:dative:definite:masculine': ['again', 'again'] })).toEqual([])
    expect(await withoutNominative({ 'article:dative:definite:masculine': ['again', 'good', 'again'] })).toEqual(['adjective:weak:dative:masculine', 'adjective:strong:dative:masculine'])
  })

  test('once three nouns fit it', async () => {
    const { adjectivePatterns, engine } = await setup({ vocabulary: [1, 2] })
    await engine.start(learner(), NOW)
    expect(await adjectivePatterns()).toEqual([])
  })

  test('off: none are made or come up, and no adjective is read', async () => {
    const { adjectivePatterns, engine, read } = await setup()
    const off = learner({ formCards: false })

    expect((await engine.start(off, NOW)).cards).toEqual([])
    expect(await engine.preview(off, NOW)).toEqual({ dueCards: 0, newWords: 0 })
    expect(await adjectivePatterns()).toEqual([])
    expect(read).not.toHaveBeenCalled()
  })
})

describe('the words it asks with', () => {
  test('a collocation of the vocabulary comes first', async () => {
    const { engine } = await setup({ adjectives: [gut, neu, jung] })
    const session = await asked(engine)

    expect(session).toHaveLength(12)
    for (const { adjectiveId, wordId } of session) expect([adjectiveId, wordId]).toEqual([103, 2])
  })

  test('without one, a noun with an adjective that suits most nouns, never an odd pair', async () => {
    // The adjective of the collocation is not in the vocabulary.
    const { engine } = await setup({ adjectives: [gut, neu, jung, declined(104, 'ledig')], vocabulary: [1, 2, 3] })

    for (const { adjectiveId, wordId } of await asked(engine)) {
      expect([101, 102]).toContain(adjectiveId)
      expect([1, 2, 3]).toContain(wordId)
    }
  })

  test('an adjective without a declension is never asked, listed with a noun or not', async () => {
    const { adjectivePatterns, engine } = await setup({ adjectives: [patternAdjective(103, 'egal', null, [1, 2, 3])] })

    expect(await asked(engine)).toEqual([])
    expect(await adjectivePatterns()).toEqual([])
  })

  const answerRight = (engine: ReviewEngine, { adjectiveId, card, wordId }: Asked, now: Date, typed: string) =>
    engine.answer(learner(), { adjectiveId, cardId: card.id, rating: 'good', reps: card.scheduling.reps, typed: [typed], wordId }, now)

  test('stay until they are answered right, then are others', async () => {
    const { engine } = await setup({ adjectives: [gut] })
    const first = await weakDative(engine)
    expect(await weakDative(engine, later(1))).toMatchObject({ adjectiveId: 101, wordId: first.wordId })

    // Wrong: the same again.
    const shown = { adjectiveId: 101, cardId: first.card.id, reps: 0, wordId: first.wordId }
    expect(await engine.check(learner(), { ...shown, typed: ['gutem'] }, later(1))).toEqual({ forms: [{ accepted: ['guten'], right: false }], status: 'wrong' })
    const again = await weakDative(engine, later(2))
    expect(again.wordId).toBe(first.wordId)

    expect(await answerRight(engine, again, later(2), 'guten')).toMatchObject({ status: 'answered' })
    const next = await weakDative(engine, later(400))
    expect(next.wordId).not.toBe(first.wordId)
    expect((await weakDative(engine, later(400))).wordId).toBe(next.wordId)
  })

  test('are another collocation after a right answer, else another pair, the same only when there is no other', async () => {
    const alt = declined(104, 'alt', 'alt', [2])
    const { engine, vocabulary } = await setup({ adjectives: [jung, alt, gut], vocabulary: [1, 2, 3, 103, 104] })
    const first = await weakDative(engine)
    expect(first.wordId).toBe(2)
    await answerRight(engine, first, NOW, first.adjectiveId === 103 ? 'jungen' : 'alten')
    const second = await weakDative(engine, later(400))
    expect([first.adjectiveId, second.adjectiveId].sort()).toEqual([103, 104])
    expect(second.wordId).toBe(2)

    // Only noun 2 with jung and the adjectives for most nouns are left.
    for (const id of [1, 3, 104]) vocabulary.removeWhere(LEARNER_ID, id, () => true)
    const third = await weakDative(engine, later(400))
    expect(third).toMatchObject({ wordId: 2 })
  })

  test('are others once one of them has left the vocabulary', async () => {
    const { engine, vocabulary } = await setup({ adjectives: [gut, jung] })
    const first = await weakDative(engine)
    expect(first).toMatchObject({ adjectiveId: 103, wordId: 2 })
    vocabulary.removeWhere(LEARNER_ID, 103, () => true)

    // The answer to the old question is not graded; the next session asks another.
    expect(await answerRight(engine, first, NOW, 'jungen')).toEqual({ status: 'not-found' })
    expect(await weakDative(engine)).toMatchObject({ adjectiveId: 101 })
  })

  test('two sessions at once ask with the same; the preview stores nothing', async () => {
    const { cards, engine } = await setup({ adjectives: [gut, neu] })
    const first = await weakDative(engine)
    await answerRight(engine, first, NOW, first.adjectiveId === 101 ? 'guten' : 'neuen')
    const before = await cards.findFormCards(LEARNER_ID)
    await engine.preview(learner(), later(400))
    expect(await cards.findFormCards(LEARNER_ID)).toEqual(before)

    const [one, two] = await Promise.all([weakDative(engine, later(400)), weakDative(engine, later(400))])
    expect([one.adjectiveId, one.wordId]).toEqual([two.adjectiveId, two.wordId])
  })
})

describe('answering', () => {
  test('is for exactly the pair shown; the log names the pattern, the noun and the adjective', async () => {
    const { cards, engine } = await setup({ adjectives: [gut, neu] })
    const shown = (await asked(engine)).find(({ pattern }) => pattern === WEAK)!
    const own = { adjectiveId: shown.adjectiveId, cardId: shown.card.id, reps: 0, wordId: shown.wordId }
    const form = shown.adjectiveId === 101 ? 'gute' : 'neue'
    const logged = cards.logOf(LEARNER_ID).length

    for (const other of [{ adjectiveId: shown.adjectiveId === 101 ? 102 : 101 }, { adjectiveId: undefined }, { wordId: shown.wordId === 1 ? 2 : 1 }]) {
      expect(await engine.check(learner(), { ...own, ...other, typed: [form] }, NOW)).toEqual({ status: 'not-found' })
      expect(await engine.answer(learner(), { ...own, ...other, rating: 'good', typed: [form] }, NOW)).toEqual({ status: 'not-found' })
    }
    // The article is in the question: it is no part of the answer.
    expect(await engine.check(learner(), { ...own, typed: [form] }, NOW)).toEqual({ forms: [{ accepted: [form], right: true }], status: 'right' })
    expect(cards.logOf(LEARNER_ID)).toHaveLength(logged)
    expect(await engine.answer(learner(), { ...own, rating: 'again', typed: [form] }, NOW)).toEqual({ status: 'refused' })
    expect(await engine.answer(learner(), { ...own, rating: 'easy', typed: [form] }, NOW)).toMatchObject({ status: 'answered' })
    expect(await engine.answer(learner(), { ...own, rating: 'easy', typed: [form] }, NOW)).toEqual({ status: 'already-answered' })
    expect(cards.logOf(LEARNER_ID).at(-1)).toMatchObject({ adjectiveId: shown.adjectiveId, pattern: WEAK, rating: 'easy', wordId: shown.wordId })
  })
})
