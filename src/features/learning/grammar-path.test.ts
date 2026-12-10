import { describe, expect, test } from 'vitest'

import { defaultLearningSetup, type LearningOptions } from '@/features/learning-options/options'
import { LearningEngine } from './engine'
import { GrammarPathEngine, usesOnlyKnownWords } from './grammar-path'
import { InMemoryGrammarIndex, InMemoryGrammarProgress } from './grammar-path-in-memory'
import type { GrammarIndexTopic } from './grammar-path-types'
import {
  InMemoryContentIndex,
  InMemoryReviewStates,
  InMemoryVocabularyRepository,
} from './in-memory'
import type { IndexWord, LearnerContext, WordId } from './types'

const NOW = new Date('2026-12-10T10:00:00.000Z')
const LEARNER_ID = 7

/** Words 1..300, 100 per batch, ids = ranks. */
const WORDS: IndexWord[] = Array.from({ length: 300 }, (_, index) => ({
  batch: Math.floor(index / 100) + 1,
  id: index + 1,
  rank: index + 1,
}))

function options(on: Partial<LearningOptions> = {}): LearningOptions {
  return { ...defaultLearningSetup.options, grammarPath: true, ...on }
}

const learner: LearnerContext = {
  dailyNewWordLimit: 20,
  id: LEARNER_ID,
  kind: 'learner',
  options: options(),
}

function visitor(currentBatch: number): LearnerContext {
  return { currentBatch, kind: 'visitor', options: options() }
}

/** `count` sentences, each using the given words (null: an unlinked token). */
function sentences(count: number, wordIds: WordId[], from = 1) {
  return Array.from({ length: count }, (_, index) => ({ id: from + index, wordIds }))
}

function topic(overrides: Partial<GrammarIndexTopic> & { id: number }): GrammarIndexTopic {
  return { exercises: [], firstBatch: 1, prerequisites: [], sentences: [], ...overrides }
}

async function setup(topics: GrammarIndexTopic[], vocabulary: WordId[] = [], { known = true } = {}) {
  const repository = new InMemoryVocabularyRepository()
  await repository.addMany(
    LEARNER_ID,
    vocabulary.map((wordId) => ({
      addedAt: NOW,
      addedHow: 'added-from-page' as const,
      known,
      retired: false,
      wordId,
    })),
  )
  const engine = new LearningEngine({
    content: new InMemoryContentIndex(WORDS),
    reviews: new InMemoryReviewStates(),
    vocabulary: repository,
  })
  const progress = new InMemoryGrammarProgress()
  const grammar = new GrammarPathEngine({ grammar: new InMemoryGrammarIndex(topics), progress })
  const load = async (who: LearnerContext = learner) => grammar.load(await engine.load(who))
  return { grammar, load, progress, repository }
}

describe('a ready topic, for a learner', () => {
  test('is ready once 10 sentences labelled with it use only words in the vocabulary', async () => {
    const { load } = await setup(
      [topic({ id: 1, sentences: [...sentences(10, [1, 2]), ...sentences(5, [1, 250], 11)] })],
      [1, 2],
    )

    expect((await load()).isReady(1)).toBe(true)
  })

  test('is not ready with only 9 such sentences', async () => {
    const { load } = await setup(
      [topic({ id: 1, sentences: [...sentences(9, [1, 2]), ...sentences(5, [1, 250], 10)] })],
      [1, 2],
    )

    expect((await load()).isReady(1)).toBe(false)
  })

  test('counts known words and leaves retired words out', async () => {
    const { load, repository } = await setup([topic({ id: 1, sentences: sentences(10, [1, 2]) })], [1])
    await repository.add(LEARNER_ID, { addedAt: NOW, addedHow: 'added-from-page', known: false, retired: true, wordId: 2 })

    expect((await load()).isReady(1)).toBe(false)
  })

  test('needs every prerequisite ready, and theirs in turn', async () => {
    const readable = sentences(10, [1])
    const { load } = await setup(
      [
        topic({ id: 1, prerequisites: [2], sentences: readable }),
        topic({ id: 2, prerequisites: [3], sentences: readable }),
        topic({ id: 3, sentences: sentences(10, [250]) }),
        topic({ id: 4, prerequisites: [2], sentences: readable }),
      ],
      [1],
    )
    const state = await load()

    expect([1, 2, 3, 4].map((id) => state.isReady(id))).toEqual([false, false, false, false])
  })

  test('ignores a prerequisite the index does not know (unpublished or archived)', async () => {
    const { load } = await setup([topic({ id: 1, prerequisites: [99], sentences: sentences(10, [1]) })], [1])

    expect((await load()).isReady(1)).toBe(true)
  })

  test('is never ready inside a prerequisite cycle, and the check ends', async () => {
    const readable = sentences(10, [1])
    const { load } = await setup(
      [
        topic({ id: 1, prerequisites: [2], sentences: readable }),
        topic({ id: 2, prerequisites: [1], sentences: readable }),
        topic({ id: 3, prerequisites: [3], sentences: readable }),
      ],
      [1],
    )
    const state = await load()

    expect([1, 2, 3].map((id) => state.isReady(id))).toEqual([false, false, false])
  })
})

describe('a ready topic, for a visitor', () => {
  test('is ready from its first batch, with its prerequisites ready the same way', async () => {
    const { load } = await setup([
      topic({ firstBatch: 1, id: 1 }),
      topic({ firstBatch: 2, id: 2 }),
      topic({ firstBatch: 1, id: 3, prerequisites: [2] }),
      topic({ firstBatch: null, id: 4 }),
    ])

    const atBatch1 = await load(visitor(1))
    const atBatch2 = await load(visitor(2))

    expect([1, 2, 3, 4].map((id) => atBatch1.isReady(id))).toEqual([true, false, false, false])
    expect([1, 2, 3, 4].map((id) => atBatch2.isReady(id))).toEqual([true, true, true, false])
  })
})

describe('whether a sentence uses only known words', () => {
  test('unlinked tokens never block it; every linked word must be known', () => {
    const known = (wordId: WordId) => wordId === 1

    expect(usesOnlyKnownWords([1, null, 1], known)).toBe(true)
    expect(usesOnlyKnownWords([1, 2], known)).toBe(false)
  })

  test('a visitor reads every word up to their current batch', async () => {
    const { load } = await setup([])
    const state = await load(visitor(2))

    expect(state.readsSentence({ wordIds: [5, 150, 200] })).toBe(true)
    expect(state.readsSentence({ wordIds: [5, 201] })).toBe(false)
  })
})

/** A topic with exact-graded exercises 11..(10+exact) and model-answer ones after them. */
function practised(id: number, exact: number, modelAnswers = 0): GrammarIndexTopic {
  return topic({
    exercises: [
      ...Array.from({ length: exact }, (_, index) => ({ grading: 'exact' as const, id: 11 + index })),
      ...Array.from({ length: modelAnswers }, (_, index) => ({ grading: 'model-answer' as const, id: 11 + exact + index })),
    ],
    id,
  })
}

let attempts = 0
/** A new attempt id for every answer, as the player makes them. */
const attemptId = () => `00000000-0000-4000-8000-${String(++attempts).padStart(12, '0')}`

function right(exerciseId: number, correct = true) {
  return { attemptId: attemptId(), correct, exerciseId, grading: 'exact' as const, items: [correct] }
}

describe('a done topic', () => {
  test('is done once every exercise is answered and at least 80% of the exact-graded ones are right', async () => {
    const { grammar, load } = await setup([practised(1, 5, 1)])
    for (const id of [11, 12, 13, 14]) await grammar.recordAttempt(LEARNER_ID, right(id), NOW)
    await grammar.recordAttempt(LEARNER_ID, right(15, false), NOW)
    expect((await load()).isDone(1)).toBe(false)

    await grammar.recordAttempt(LEARNER_ID, { attemptId: attemptId(), exerciseId: 16, grading: 'model-answer' }, NOW)
    expect((await load()).isDone(1)).toBe(true)
  })

  test('is done at exactly 80% of 15 exercises', async () => {
    const { grammar, load } = await setup([practised(1, 15)])
    for (let id = 11; id <= 25; id++) await grammar.recordAttempt(LEARNER_ID, right(id, id <= 22), NOW)

    expect((await load()).isDone(1)).toBe(true)
  })

  test('is not done below 80%', async () => {
    const { grammar, load } = await setup([practised(1, 4)])
    for (const id of [11, 12, 13]) await grammar.recordAttempt(LEARNER_ID, right(id), NOW)
    await grammar.recordAttempt(LEARNER_ID, right(14, false), NOW)

    expect((await load()).isDone(1)).toBe(false)
  })

  test('counts an exercise right only when every item is right', async () => {
    const { grammar, load } = await setup([practised(1, 1)])
    await grammar.recordAttempt(LEARNER_ID, { attemptId: attemptId(), correct: false, exerciseId: 11, grading: 'exact', items: [true, true, false] }, NOW)

    expect((await load()).isDone(1)).toBe(false)
  })

  test('a retry replaces the latest result, and every attempt is kept', async () => {
    const { grammar, load, progress } = await setup([practised(1, 1)])
    await grammar.recordAttempt(LEARNER_ID, right(11, false), NOW)
    await grammar.recordAttempt(LEARNER_ID, right(11), new Date('2026-12-10T10:05:00.000Z'))

    const state = await load()
    expect(state.isDone(1)).toBe(true)
    expect(state.resultOf(11)).toMatchObject({ attempts: 2, correct: true })
    expect(progress.attemptsOf(LEARNER_ID)).toHaveLength(2)
  })

  test('ignores results of exercises that are not the topic’s', async () => {
    const { grammar, load } = await setup([practised(1, 1), practised(2, 0)])
    await grammar.recordAttempt(LEARNER_ID, right(99), NOW)

    expect((await load()).isDone(1)).toBe(false)
  })

  test('is done when the learner marks it done, and not once they mark it not done', async () => {
    const { grammar, load } = await setup([practised(1, 3)])
    await grammar.setDoneMark(LEARNER_ID, 1, true)
    expect((await load()).isDone(1)).toBe(true)
    expect((await load()).isMarkedDone(1)).toBe(true)

    await grammar.setDoneMark(LEARNER_ID, 1, false)
    expect((await load()).isDone(1)).toBe(false)
  })

  test('without exercises is done only when marked', async () => {
    const { grammar, load } = await setup([practised(1, 0)])
    expect((await load()).isDone(1)).toBe(false)

    await grammar.setDoneMark(LEARNER_ID, 1, true)
    expect((await load()).isDone(1)).toBe(true)
  })

  test('a topic’s progress: exercises answered and exact-graded ones right', async () => {
    const { grammar, load } = await setup([practised(1, 3, 1)])
    await grammar.recordAttempt(LEARNER_ID, right(11), NOW)
    await grammar.recordAttempt(LEARNER_ID, right(12, false), NOW)
    await grammar.recordAttempt(LEARNER_ID, { attemptId: attemptId(), exerciseId: 14, grading: 'model-answer' }, NOW)

    expect((await load()).progressOf(1)).toEqual({ answered: 3, exactGraded: 3, exactRight: 1, exercises: 4 })
  })

  test('a visitor’s topics are never done, and nothing is kept for them', async () => {
    const { load } = await setup([practised(1, 0)])

    expect((await load(visitor(3))).isDone(1)).toBe(false)
    expect((await load(visitor(3))).progressOf(1)).toBeNull()
  })
})

describe('sorting a topic’s sentences and exercises', () => {
  test('puts those within the vocabulary first, otherwise keeping their order', async () => {
    const { load } = await setup([], [1, 2])
    const items = [
      { name: 'a', wordIds: [1, 250] },
      { name: 'b', wordIds: [2] },
      { name: 'c', wordIds: [251] },
      { name: 'd', wordIds: [1, 2] },
    ]

    const sorted = (await load()).withinVocabularyFirst(items, (item) => item.wordIds)

    expect(sorted.map((item) => item.name)).toEqual(['b', 'd', 'a', 'c'])
  })
})

describe('a topic’s mark on the grammar path', () => {
  test('is done, ready or not yet, done first', async () => {
    const { grammar, load } = await setup(
      [
        topic({ id: 1, sentences: sentences(10, [1]) }),
        topic({ id: 2, sentences: sentences(10, [1]) }),
        topic({ id: 3, sentences: sentences(10, [250]) }),
      ],
      [1],
    )
    await grammar.setDoneMark(LEARNER_ID, 1, true)

    const state = await load()

    expect([1, 2, 3].map((id) => state.markOf(id))).toEqual(['done', 'ready', 'not-yet'])
  })
})
