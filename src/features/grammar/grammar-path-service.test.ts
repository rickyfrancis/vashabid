import type { Example, GrammarExercise, GrammarTopic } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { defaultLearningSetup } from '@/features/learning-options/options'
import { LearningEngine } from '@/features/learning/engine'
import { GrammarPathEngine } from '@/features/learning/grammar-path'
import { InMemoryGrammarIndex, InMemoryGrammarProgress } from '@/features/learning/grammar-path-in-memory'
import type { GrammarIndexTopic } from '@/features/learning/grammar-path-types'
import { InMemoryContentIndex, InMemoryReviewStates, InMemoryVocabularyRepository } from '@/features/learning/in-memory'
import { richTextParagraphs } from '@/lib/payload/fields/rich-text'
import { GrammarService } from './service'

const LEARNER_ID = 7
const NOW = new Date('2026-12-10T10:00:00.000Z')

function grammarTopic(id: number, slug: string, order: number): GrammarTopic {
  return {
    _status: 'published',
    cefrLevel: 'A1',
    createdAt: '2026-01-01T00:00:00.000Z',
    english: { explanations: [{ explanation: richTextParagraphs('Explained.'), id: 'e1' }] },
    englishTitle: slug,
    id,
    name: slug,
    order,
    slug,
    summary: 'A summary.',
    updatedAt: '2026-01-01T00:00:00.000Z',
  } as GrammarTopic
}

const pronouns = grammarTopic(1, 'personal-pronouns', 1)
const present = grammarTopic(2, 'present-regular', 2)
const dative = grammarTopic(3, 'dative', 3)

function example(id: number, order: number, words: number[]): Example {
  return {
    _status: 'published',
    createdAt: '2026-01-01T00:00:00.000Z',
    germanSentence: `Satz ${id}.`,
    grammarTopic: 1,
    id,
    kind: 'learner-sentence',
    lifecycleStatus: 'active',
    order,
    tokenLinks: [{ end: 4, start: 0, word: words[0] ?? null }, ...words.slice(1).map((word) => ({ end: 4, start: 0, word }))],
    updatedAt: '2026-01-01T00:00:00.000Z',
  } as Example
}

function exercise(id: number, order: number, set: string): GrammarExercise {
  return {
    answers: [{ alternatives: [], answer: 'ich' }],
    exerciseType: 'fill-in',
    grading: 'exact',
    id,
    order,
    prompt: `___ (${id})`,
    set,
  } as unknown as GrammarExercise
}

/** Ten readable sentences (word 1) make a topic ready. */
const readable = Array.from({ length: 10 }, (_, index) => ({ id: index + 1, wordIds: [1] }))

async function harness() {
  const index: GrammarIndexTopic[] = [
    { exercises: [{ grading: 'exact', id: 11 }, { grading: 'exact', id: 12 }], firstBatch: 1, id: 1, prerequisites: [], sentences: readable },
    { exercises: [], firstBatch: 1, id: 2, prerequisites: [], sentences: readable },
    { exercises: [], firstBatch: 1, id: 3, prerequisites: [], sentences: [] },
  ]
  const vocabulary = new InMemoryVocabularyRepository()
  await vocabulary.add(LEARNER_ID, { addedAt: NOW, addedHow: 'added-from-page', known: true, retired: false, wordId: 1 })
  const progress = new InMemoryGrammarProgress()
  const grammar = new GrammarPathEngine({ grammar: new InMemoryGrammarIndex(index), progress })
  await grammar.setDoneMark(LEARNER_ID, 2, true)
  await grammar.recordAttempt(LEARNER_ID, { attemptId: '00000000-0000-4000-8000-000000000001', correct: false, exerciseId: 12, grading: 'exact', items: [false] }, NOW)
  const learnerState = await new LearningEngine({
    content: new InMemoryContentIndex([1, 2, 3].map((id) => ({ batch: 1, id, rank: id }))),
    reviews: new InMemoryReviewStates(),
    vocabulary,
  }).load({
    dailyNewWordLimit: 20,
    id: LEARNER_ID,
    kind: 'learner',
    options: { ...defaultLearningSetup.options, grammarPath: true },
  })
  const path = await grammar.load(learnerState)

  const examples = [example(101, 1, [2]), example(102, 2, [1]), example(103, 3, [1, 3]), example(104, 4, [])]
  // Exercise 11 uses word 3 (not in the vocabulary), 12 and 13 word 1.
  const exerciseWords = vi.fn(async () => new Map([[11, [3]], [12, [1]], [13, [1]], [14, [3]]]))
  const service = new GrammarService(
    {
      findPublishedByIDs: vi.fn().mockResolvedValue([]),
      findPublishedBySlug: vi.fn().mockResolvedValue(pronouns),
      findPublishedForBrowse: vi.fn().mockResolvedValue([pronouns, present, dative]),
      findPublishedTitles: vi.fn().mockResolvedValue([pronouns, present, dative]),
    },
    { findForBrowse: vi.fn().mockResolvedValue([]) },
    { findPublishedByIDs: vi.fn().mockResolvedValue([]) },
    { toRelatedWord: vi.fn() },
    { findPublishedByGrammarTopicID: vi.fn().mockResolvedValue([]) } as never,
    {
      findPublishedByTopicID: vi
        .fn()
        .mockResolvedValue([exercise(11, 1, 'a'), exercise(12, 2, 'a'), exercise(13, 3, 'b'), exercise(14, 4, 'c')]),
    },
    { findPublishedByGrammarTopicID: vi.fn().mockResolvedValue(examples) },
    { findByIDs: vi.fn().mockResolvedValue([]) },
    exerciseWords,
  )
  return { exerciseWords, path, service }
}

describe('the grammar path page (the grammar topic list)', () => {
  test('marks each topic done, ready or not yet with the grammar path on', async () => {
    const { path, service } = await harness()

    const result = await service.getBrowsePage({}, path)

    if (result.kind !== 'page') throw new Error('expected a page')
    expect(result.page.topics.map((card) => [card.slug, card.mark])).toEqual([
      ['personal-pronouns', 'ready'],
      ['present-regular', 'done'],
      ['dative', 'not-yet'],
    ])
  })

  test('shows the list as now without it', async () => {
    const { service } = await harness()

    const result = await service.getBrowsePage({})

    if (result.kind !== 'page') throw new Error('expected a page')
    expect(result.page.topics.map((card) => card.mark)).toEqual([null, null, null])
  })
})

describe('a topic page on the grammar path', () => {
  test('sorts its examples within the vocabulary first, otherwise in Wörter’s order', async () => {
    const { path, service } = await harness()

    const detail = await service.getDetailPage('personal-pronouns', undefined, path)

    expect(detail?.grammarExamples.map((entry) => entry.germanSentence)).toEqual([
      'Satz 102.',
      'Satz 104.',
      'Satz 101.',
      'Satz 103.',
    ])
  })

  test('sorts its exercises within the vocabulary first: sets whose exercises all are, then within each set', async () => {
    const { exerciseWords, path, service } = await harness()

    const detail = await service.getDetailPage('personal-pronouns', undefined, path)

    expect(detail?.exerciseSets.map((set) => [set.set, set.exercises.map((entry) => entry.id)])).toEqual([
      ['b', [13]],
      ['a', [12, 11]],
      ['c', [14]],
    ])
    expect(exerciseWords).toHaveBeenCalledTimes(1)
  })

  test('says how the learner stands: its mark, the done mark, progress and each exercise’s last result', async () => {
    const { path, service } = await harness()

    const detail = await service.getDetailPage('personal-pronouns', undefined, path)

    expect(detail?.grammarPath).toEqual({
      doneByExercises: false,
      lastResults: { 12: 'wrong' },
      mark: 'ready',
      markedDone: false,
      progress: { answered: 1, exactGraded: 2, exactRight: 0, exercises: 2 },
      ready: true,
    })
  })

  test('without the grammar path keeps Wörter’s order, marks nothing and links no exercise', async () => {
    const { exerciseWords, service } = await harness()

    const detail = await service.getDetailPage('personal-pronouns')

    expect(detail?.grammarExamples.map((entry) => entry.germanSentence)).toEqual([
      'Satz 101.',
      'Satz 102.',
      'Satz 103.',
      'Satz 104.',
    ])
    expect(detail?.exerciseSets.map((set) => set.set)).toEqual(['a', 'b', 'c'])
    expect(detail?.grammarPath).toBeNull()
    expect(exerciseWords).not.toHaveBeenCalled()
  })
})
