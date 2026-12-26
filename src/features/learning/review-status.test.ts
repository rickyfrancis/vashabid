import { describe, expect, test } from 'vitest'

import { defaultLearningSetup, type LearningOptions } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { InMemoryContentIndex, InMemoryReviewCards, InMemoryVocabularyRepository } from './in-memory'
import type { NewReviewCard } from './review-types'
import type { SchedulerState } from './scheduler'
import type { IndexWord, LearnerContext } from './types'
import { VocabularyService } from './vocabulary-service'

const NOW = new Date('2026-11-28T10:00:00.000Z')
const BROT = 4

function learner(id = 7, on: Partial<LearningOptions> = {}): Extract<LearnerContext, { kind: 'learner' }> {
  return { dailyNewWordLimit: 20, id, kind: 'learner', options: { ...defaultLearningSetup.options, ...on } }
}

/** A review card of a new word as a session makes it: due at once, never answered. */
function untouched(cardType: NewReviewCard['cardType'] = 'meaning'): NewReviewCard {
  const made = card(NOW.toISOString(), 0, cardType)
  return { ...made, scheduling: { ...made.scheduling, lastReview: null, reps: 0, state: 'new' } }
}

/** An answered review card of a word, due at `due` with the FSRS stability `stability` (days). */
function card(due: string, stability: number, cardType: NewReviewCard['cardType'] = 'meaning'): NewReviewCard {
  const scheduling: SchedulerState = {
    difficulty: 5,
    due: new Date(due),
    elapsedDays: 0,
    lapses: 0,
    lastReview: NOW,
    learningStep: 0,
    reps: 1,
    scheduledDays: 1,
    stability,
    state: 'review',
  }
  return { cardType, createdAt: NOW, scheduling, wordId: BROT }
}

function setup(words: IndexWord[] = [{ batch: 1, id: BROT, rank: 4 }]) {
  const reviews = new InMemoryReviewCards()
  const vocabulary = new InMemoryVocabularyRepository()
  const engine = new LearningEngine({ content: new InMemoryContentIndex(words), reviews, vocabulary })
  return { engine, reviews, vocabulary }
}

describe("a word's review status", () => {
  test('a word added but not yet reviewed is waiting to be learnt', async () => {
    const { engine } = setup()
    await engine.addWord(7, BROT, { known: false }, NOW)

    expect(await engine.reviewStatusOf(learner(), BROT)).toEqual({ kind: 'waiting' })
  })

  test('a word a session took in but the learner left unanswered is still waiting to be learnt', async () => {
    const { engine, reviews } = setup()
    await engine.addWord(7, BROT, { known: false }, NOW)
    await reviews.addMany(7, [untouched(), untouched('gender-and-plural')])

    expect(await engine.reviewStatusOf(learner(), BROT)).toEqual({ kind: 'waiting' })
  })

  test('one answered card ends the waiting, though others are untouched', async () => {
    const { engine, reviews } = setup()
    await engine.addWord(7, BROT, { known: false }, NOW)
    await reviews.addMany(7, [card('2026-12-03T08:00:00.000Z', 3), untouched('gender-and-plural')])

    expect(await engine.reviewStatusOf(learner(), BROT)).toEqual({ due: NOW, kind: 'scheduled', stage: 'learning' })
  })

  test('a reviewed word says its learning stage and the earliest due date of its own review cards', async () => {
    const { engine, reviews } = setup()
    await engine.addWord(7, BROT, { known: false }, NOW)
    await reviews.addMany(7, [
      card('2026-12-09T08:00:00.000Z', 30),
      card('2026-12-03T08:00:00.000Z', 25, 'gender-and-plural'),
      // Not part of the word's card set: neither its stage nor its date counts.
      card('2026-11-29T08:00:00.000Z', 1, 'collocation'),
      card('2026-11-28T08:00:00.000Z', 1, 'present-forms'),
    ])

    expect(await engine.reviewStatusOf(learner(), BROT)).toEqual({
      due: new Date('2026-12-03T08:00:00.000Z'),
      kind: 'scheduled',
      stage: 'learnt',
    })
  })

  test('it is learnt only once every one of its review cards is solidly remembered', async () => {
    const { engine, reviews } = setup()
    await engine.addWord(7, BROT, { known: false }, NOW)
    await reviews.addMany(7, [card('2026-12-09T08:00:00.000Z', 30), card('2026-12-09T08:00:00.000Z', 20.9, 'principal-parts')])

    expect(await engine.reviewStatusOf(learner(), BROT)).toMatchObject({ stage: 'learning' })
  })

  test('a known word and a word not in the vocabulary have nothing to say', async () => {
    const { engine, reviews } = setup()
    expect(await engine.reviewStatusOf(learner(), BROT)).toBeNull()

    await engine.addWord(7, BROT, { known: true }, NOW)
    await reviews.addMany(7, [card('2026-12-09T08:00:00.000Z', 30)])
    expect(await engine.reviewStatusOf(learner(), BROT)).toBeNull()
  })

  describe.each([
    ['hidden from the learner as vulgar or offensive', false, [{ batch: 1, id: BROT, rank: 4, usageLabels: ['vulgar' as const] }], true],
    ['retired', true, [{ batch: 1, id: BROT, rank: 4 }], false],
    ['no longer published', false, [], false],
  ])('a word that never comes up (%s)', (_, retired, words, hide) => {
    const who = learner(7, { hideVulgarAndOffensiveWords: hide })
    const add = async (vocabulary: InMemoryVocabularyRepository) =>
      vocabulary.add(7, { addedAt: NOW, addedHow: 'added-from-page', known: false, retired, wordId: BROT })

    test('keeps its learning stage but has no date', async () => {
      const { engine, reviews, vocabulary } = setup(words)
      await add(vocabulary)
      await reviews.addMany(7, [card('2026-11-20T08:00:00.000Z', 3)])

      expect(await engine.reviewStatusOf(who, BROT)).toEqual({ due: null, kind: 'scheduled', stage: 'learning' })
    })

    test('is not waiting to be learnt when it has no review card', async () => {
      const { engine, vocabulary } = setup(words)
      await add(vocabulary)

      expect(await engine.reviewStatusOf(who, BROT)).toBeNull()
    })
  })

  test('a learner sees only their own vocabulary and cards', async () => {
    const { engine, reviews } = setup()
    await engine.addWord(7, BROT, { known: false }, NOW)
    await engine.addWord(8, BROT, { known: false }, NOW)
    await reviews.addMany(8, [card('2026-11-29T08:00:00.000Z', 40)])

    expect(await engine.reviewStatusOf(learner(7), BROT)).toEqual({ kind: 'waiting' })
    expect(await engine.reviewStatusOf(learner(8), BROT)).toMatchObject({ stage: 'learnt' })
    expect(await engine.reviewStatusOf(learner(9), BROT)).toBeNull()
  })
})

describe("a word page's review status", () => {
  function service() {
    const parts = setup()
    const findWordId = async (slug: string) => (slug === 'das-brot' ? BROT : null)
    // 11:00 in Berlin on 28 November.
    const vocabulary = new VocabularyService(() => parts.engine, findWordId, () => NOW)
    const statusOf = (actor: null | { id: number } = { id: 7 }, slug = 'das-brot') =>
      vocabulary.reviewStatusOf(slug, actor, defaultLearningSetup.options)
    return { ...parts, statusOf }
  }

  test.each([
    ['a due date that has passed', '2026-11-20T08:00:00.000Z', { when: 'now' }],
    ['this very moment', '2026-11-28T10:00:00.000Z', { when: 'now' }],
    ['later the same day in Berlin', '2026-11-28T22:59:00.000Z', { when: 'today' }],
    ['after midnight in Berlin, still today in UTC', '2026-11-28T23:00:00.000Z', { when: 'tomorrow' }],
    ['the end of tomorrow in Berlin', '2026-11-29T22:59:00.000Z', { when: 'tomorrow' }],
    ['the day after tomorrow', '2026-11-29T23:00:00.000Z', { at: '2026-11-29T23:00:00.000Z', when: 'date' }],
  ])('says when it comes up next: %s', async (_, due, next) => {
    const { engine, reviews, statusOf } = service()
    await engine.addWord(7, BROT, { known: false }, NOW)
    await reviews.addMany(7, [card(due, 3)])

    expect(await statusOf()).toEqual({ kind: 'scheduled', next, stage: 'learning' })
  })

  test('says that an added word is waiting to be learnt', async () => {
    const { engine, statusOf } = service()
    await engine.addWord(7, BROT, { known: false }, NOW)

    expect(await statusOf()).toEqual({ kind: 'waiting' })
  })

  test('says that a word of a session left early is waiting, not due', async () => {
    const { engine, reviews, statusOf } = service()
    await engine.addWord(7, BROT, { known: false }, NOW)
    await reviews.addMany(7, [untouched()])

    expect(await statusOf()).toEqual({ kind: 'waiting' })
  })

  test('says nothing to a visitor, to a learner without the word, or about an unknown word', async () => {
    const { engine, statusOf } = service()
    await engine.addWord(7, BROT, { known: false }, NOW)

    expect(await statusOf(null)).toBeNull()
    expect(await statusOf({ id: 8 })).toBeNull()
    expect(await statusOf({ id: 7 }, 'nope')).toBeNull()
  })
})
