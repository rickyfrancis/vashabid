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
function sentences(count: number, wordIds: (WordId | null)[], from = 1) {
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
